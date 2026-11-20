import { useMemo, useState } from "react";
import type { InstallPlan, InstallResult, VaultSnapshot } from "@vaultdesk/core";
import type { ToolPreset } from "@vaultdesk/schema";
import type { InstallIntent } from "../../types";
import { call, errorMessage } from "../../api";
import { Icon } from "../icons";
import { Button, Callout, ErrorBoundary, Field, Modal, StatusPill } from "../ui";

// Keep the picker responsive when a Vault contains hundreds or thousands of
// skills. Selection actions still operate on the complete filtered set.
const MAX_RENDERED_PICKER_SKILLS = 240;

function uniqueTargetId(existing: VaultSnapshot["targets"], base = "agents-shared"): string {
  if (!existing.some((target) => target.id === base)) return base;
  let index = 2;
  while (existing.some((target) => target.id === `${base}-${index}`)) index += 1;
  return `${base}-${index}`;
}

export function InstallModal(props: {
  vault: VaultSnapshot;
  intent: InstallIntent;
  presets: ToolPreset[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  return (
    <ErrorBoundary
      fallback={() => (
        <Modal
          title="批量分发暂不可用"
          subtitle="技能列表过大或渲染失败，已保护当前窗口。"
          onClose={props.onClose}
          footer={<Button variant="primary" onClick={props.onClose}>关闭</Button>}
        >
          <Callout tone="danger" title="请核对分发结果">
            <p>分发窗口渲染失败，界面已保护。请关闭后刷新仓库状态；如果已点击确认分发，请先查看活动记录再重试。</p>
          </Callout>
        </Modal>
      )}
    >
      <InstallModalContent {...props} />
    </ErrorBoundary>
  );
}

function InstallModalContent({
  vault,
  intent,
  presets,
  onClose,
  onDone,
}: {
  vault: VaultSnapshot;
  intent: InstallIntent;
  presets: ToolPreset[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const fixedTarget = intent.mode === "reinstall" || intent.mode === "add";
  const target = fixedTarget ? vault.targets.find((entry) => entry.id === intent.targetId) : undefined;
  const fixedSkills = intent.mode === "reinstall" || intent.mode === "skills";
  const [names, setNames] = useState<string[]>(intent.mode === "skills" ? intent.names : intent.mode === "reinstall" ? target?.skills ?? [] : []);
  const [dest, setDest] = useState(target?.dest ?? "~/.agents/skills");
  const [id, setId] = useState(target?.id ?? uniqueTargetId(vault.targets));
  const [destinationChoice, setDestinationChoice] = useState(intent.mode === "skills" && vault.targets.length > 0 ? "" : "new");
  const [selectedPreset, setSelectedPreset] = useState<ToolPreset | null>(null);
  const [plan, setPlan] = useState<InstallPlan | null>(null);
  const [result, setResult] = useState<InstallResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [renderLimit, setRenderLimit] = useState(MAX_RENDERED_PICKER_SKILLS);
  const targetSkillNames = useMemo(() => new Set(target?.skills ?? []), [target?.skills]);
  const vaultSkillNames = useMemo(() => new Set(vault.skills.map((skill) => skill.name)), [vault.skills]);
  const availableSkills = useMemo(
    () => vault.skills.filter((skill) => intent.mode !== "add" || !targetSkillNames.has(skill.name)),
    [vault.skills, intent.mode, targetSkillNames],
  );
  const selectedNames = useMemo(() => new Set(names), [names]);
  const chosenTarget = destinationChoice === "new" ? undefined : vault.targets.find((entry) => entry.id === destinationChoice);
  const validScope = (!fixedTarget || Boolean(target)) && names.length > 0 && names.every((name) => vaultSkillNames.has(name));
  const destinationReady = intent.mode !== "skills" || (destinationChoice === "new" ? Boolean(dest.trim() && id.trim()) : Boolean(chosenTarget));
  const canSubmit = vault.format === "v2" && validScope && destinationReady;
  const title = intent.mode === "reinstall" ? `重新分发到 ${intent.targetId}` : intent.mode === "add" ? `向 ${intent.targetId} 追加技能` : intent.mode === "skills" ? names.length === 1 ? `分发 ${names[0]}` : `分发 ${names.length} 个技能` : "分发技能";
  const actionLabel = intent.mode === "reinstall" ? "确认重新分发" : intent.mode === "add" ? "确认追加" : chosenTarget ? "确认分发到目标" : "确认分发";
  const installTarget = selectedPreset ? { preset: selectedPreset.id } : { dest, ...(id.trim() ? { id: id.trim() } : {}) };
  function close(): void {
    if (busy) return;
    if (result) onDone(`已${intent.mode === "reinstall" ? "重新分发" : "分发"} ${result.installed} 个技能到 ${result.targetId}`);
    else onClose();
  }

  const grouped = useMemo(() => {
    const map = new Map<string, typeof vault.skills>();
    const needle = query.trim().toLowerCase();
    for (const skill of availableSkills) {
      if (needle && !`${skill.name} ${skill.sourceName} ${skill.description}`.toLowerCase().includes(needle)) continue;
      const list = map.get(skill.sourceName) ?? [];
      list.push(skill);
      map.set(skill.sourceName, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [availableSkills, query]);

  const renderedGroups = useMemo(() => {
    let remaining = renderLimit;
    return grouped.flatMap(([sourceName, skills]) => {
      if (remaining <= 0) return [];
      const visible = skills.slice(0, remaining);
      remaining -= visible.length;
      return visible.length > 0 ? [[sourceName, visible] as const] : [];
    });
  }, [grouped, renderLimit]);
  const matchingSkillCount = grouped.reduce((total, [, skills]) => total + skills.length, 0);
  const renderedSkillCount = renderedGroups.reduce((total, [, skills]) => total + skills.length, 0);

  function resetPreview(): void {
    setPlan(null);
    setResult(null);
    setError(null);
  }

  function toggleSkill(name: string): void {
    resetPreview();
    setNames((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return [...next];
    });
  }

  function applyPreset(preset: ToolPreset): void {
    resetPreview();
    setSelectedPreset(preset);
    setDest(preset.dest);
    setId(vault.targets.find((entry) => entry.dest === preset.dest)?.id ?? preset.id);
  }

  async function preview(): Promise<void> {
    if (!canSubmit || busy || result) return;
    setBusy(true);
    setError(null);
    try {
      const next = await call<InstallResult>("target.install", {
        vaultPath: vault.path,
        names,
        skillsOnly: true,
        ...installTarget,
        dryRun: true,
        confirm: false,
      });
      setPlan(next.plan);
      setResult(null);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function apply(): Promise<void> {
    if (!canSubmit || !plan || busy || result) return;
    setBusy(true);
    setError(null);
    try {
      const next = await call<InstallResult>("target.install", {
        vaultPath: vault.path,
        names,
        skillsOnly: true,
        ...installTarget,
        dryRun: false,
        confirm: true,
      });
      setResult(next);
      setPlan(next.plan);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      subtitle={intent.mode === "reinstall" ? "将此目标已登记的技能重新写入原目录。请先预览替换内容。" : intent.mode === "add" ? "只选择要追加到此目标的技能。" : intent.mode === "skills" ? "选择已登记目标，或新建目录；预览后确认分发。" : "选择技能和目标目录，预览后确认分发。"}
      onClose={close}
      width={fixedSkills ? "default" : "wide"}
      dismissable={!busy}
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>
            {result ? "关闭" : "取消"}
          </Button>
          {result ? (
            <Button variant="primary" onClick={close}>
              完成
            </Button>
          ) : (
            <>
              <Button variant="quiet" icon="shield" onClick={() => void preview()} disabled={!canSubmit || busy}>
                预览计划
              </Button>
              <Button
                variant="primary"
                icon="download"
                onClick={() => void apply()}
                loading={busy}
                disabled={!canSubmit || !plan}
              >
                {actionLabel}
              </Button>
            </>
          )}
        </>
      }
    >
      {vault.format !== "v2" ? (
        <Callout tone="warn" title="v1 仓库只读">
          <p>技能分发需要 v2 元数据。先迁移仓库。</p>
        </Callout>
      ) : null}

      {error ? (
        <Callout tone="danger" title="分发失败">
          <p>{error}</p>
        </Callout>
      ) : null}

      {fixedTarget && !target ? <Callout tone="danger" title="分发目标已不存在"><p>请关闭此窗口，刷新后重新选择目标。</p></Callout> : null}
      {target ? (
        <section className="install-context" aria-label="分发目标信息">
          <div className="install-context-head"><strong>{target.id}</strong><StatusPill tone={target.installAfterUpdate ? "accent" : "muted"}>{target.installAfterUpdate ? "自动同步已开启" : "自动同步已暂停"}</StatusPill></div>
          <p className="mono">{target.expandedDest}</p>
          <p className="muted-small">{intent.mode === "reinstall" ? `本次仅重新分发已登记的 ${names.length} 个技能。` : `已登记 ${target.skills.length} 个技能，请选择要追加的技能。`}{!target.installAfterUpdate ? " 完成后仍保持暂停。" : ""}</p>
        </section>
      ) : null}

      <fieldset className="install-fields" disabled={busy || Boolean(result)}>
      {intent.mode === "skills" && vault.targets.length > 0 ? (
        <section className="install-destination-picker" aria-label="选择分发目标">
          <div className="install-destination-heading">
            <h3>分发到</h3>
            <span>{vault.targets.length} 个已登记目标</span>
          </div>
          <div className="install-destination-options">
            {!destinationChoice ? (
              <div className="install-destination-placeholder" role="status">
                <Icon name="target" size={16} />
                <span><strong>请选择一个分发目标</strong><small>选已有目标以追加技能，或新建一个目录。</small></span>
              </div>
            ) : null}
            {vault.targets.map((entry) => (
              <label className={`install-destination-option ${destinationChoice === entry.id ? "is-selected" : ""}`} key={entry.id}>
                <input
                  type="radio"
                  name="install-destination"
                  value={entry.id}
                  checked={destinationChoice === entry.id}
                  onChange={() => {
                    resetPreview();
                    setSelectedPreset(null);
                    setDestinationChoice(entry.id);
                    setDest(entry.dest);
                    setId(entry.id);
                  }}
                />
                <span className="install-destination-option-main">
                  <strong>{entry.id}</strong>
                  <span className="mono">{entry.expandedDest}</span>
                </span>
                <StatusPill tone={entry.installAfterUpdate ? "accent" : "muted"}>{entry.installAfterUpdate ? "自动同步" : "已暂停"}</StatusPill>
              </label>
            ))}
            <label className={`install-destination-option is-new ${destinationChoice === "new" ? "is-selected" : ""}`}>
              <input
                type="radio"
                name="install-destination"
                value="new"
                checked={destinationChoice === "new"}
                onChange={() => {
                  resetPreview();
                  setSelectedPreset(null);
                  setDestinationChoice("new");
                  setDest("~/.agents/skills");
                  setId(uniqueTargetId(vault.targets));
                }}
              />
              <span className="install-destination-option-main">
                <strong>新建分发目标</strong>
                <span>指定新目录并登记目标规则</span>
              </span>
            </label>
          </div>
        </section>
      ) : null}
      {!fixedTarget && (intent.mode !== "skills" || destinationChoice === "new") ? <div className="install-form">
        <Field label="分发目标目录" hint="绝对路径或 ~/ 开头，不能位于仓库内。">
          <input
            className="input mono"
            value={dest}
            onChange={(event) => {
              setSelectedPreset(null);
              setDest(event.target.value);
              resetPreview();
            }}
          />
        </Field>
        <Field label="目标 ID" hint={selectedPreset ? "预设按实际目录复用已登记目标，预览会显示最终 ID。" : "用于 vault.yml 与备份目录。"}>
          <input
            className="input"
            value={selectedPreset && plan ? plan.targetId : id}
            onChange={(event) => {
              setSelectedPreset(null);
              setId(event.target.value);
              resetPreview();
            }}
          />
        </Field>
        <Field label="快捷预设" hint="预设对应用户级目录。文件校验完成后，可在客户端检查技能是否已发现。">
          <div className="preset-chips">
            {presets.map((preset) => (
              <button type="button" className="preset-chip" key={preset.id} aria-pressed={selectedPreset?.id === preset.id} onClick={() => applyPreset(preset)}>
                <Icon name="folder" size={12} />
                {preset.label}
              </button>
            ))}
          </div>
          {selectedPreset?.notes ? <p className="muted-small">{selectedPreset.notes}</p> : null}
        </Field>
      </div> : null}
      {intent.mode === "skills" && chosenTarget ? (
        <section className="install-context" aria-label="所选分发目标">
          <div className="install-context-head"><strong>追加到 {chosenTarget.id}</strong><StatusPill tone={chosenTarget.installAfterUpdate ? "accent" : "muted"}>{chosenTarget.installAfterUpdate ? "自动同步已开启" : "自动同步已暂停"}</StatusPill></div>
          <p className="mono">{chosenTarget.expandedDest}</p>
          <p className="muted-small">已有技能会在预览中标明替换操作；目标的同步设置保持不变。</p>
        </section>
      ) : null}

      {fixedSkills ? (
        <section className="install-scope" aria-label="本次分发的技能">
          <h3>本次{intent.mode === "reinstall" ? "重新分发" : "分发"} · {names.length} 个技能</h3>
          <ul>{names.map((name) => <li key={name}><Icon name="skill" size={16} /><span>{name}</span></li>)}</ul>
          {!validScope ? <p className="muted-small">有技能已不存在，请关闭后刷新仓库。</p> : null}
        </section>
      ) : <div className="install-skill-picker">
        <div className="picker-head">
          <span>{intent.mode === "add" ? "选择新增技能" : "选择技能"} · 已选 {names.length} 项</span>
          <div>
            <button
              className="text-link"
              onClick={() => {
                resetPreview();
                const needle = query.trim().toLowerCase();
                const matchingNames = availableSkills
                  .filter((skill) => !needle || `${skill.name} ${skill.sourceName} ${skill.description}`.toLowerCase().includes(needle))
                  .map((skill) => skill.name);
                setNames((current) => [...new Set([...current, ...matchingNames])]);
              }}
            >
              {query.trim() ? "全选结果" : "全选"}
            </button>
            <button
              className="text-link"
              onClick={() => {
                resetPreview();
                setNames([]);
              }}
            >
              清空
            </button>
          </div>
        </div>
        <div className="picker-search"><input className="input" type="search" aria-label="搜索可分发技能" placeholder="搜索技能或来源" value={query} onChange={(event) => { setQuery(event.target.value); setRenderLimit(MAX_RENDERED_PICKER_SKILLS); }} /></div>
        <div className="picker-groups" aria-busy={busy}>
          {grouped.length === 0 ? <p className="muted-small">{availableSkills.length === 0 ? "所有技能都已登记到此目标。" : "没有匹配的技能。"}</p> : null}
          {renderedGroups.map(([sourceName, skills]) => (
            <div className="picker-group" key={sourceName}>
              <span className="picker-group-name">{sourceName}</span>
              <div className="picker-chips">
                {skills.map((skill) => (
                  <label className={`picker-chip ${selectedNames.has(skill.name) ? "is-active" : ""}`} key={`${sourceName}:${skill.name}`}>
                    <input
                      type="checkbox"
                      checked={selectedNames.has(skill.name)}
                      onChange={() => toggleSkill(skill.name)}
                    />
                    <span>{skill.name}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
          {matchingSkillCount > renderedSkillCount ? (
            <div className="picker-limit-notice">
              <span>已显示 {renderedSkillCount} / {matchingSkillCount} 项。使用搜索定位技能，或全选当前结果。</span>
              <button className="text-link" onClick={() => setRenderLimit((current) => current + MAX_RENDERED_PICKER_SKILLS)}>
                再显示 {Math.min(MAX_RENDERED_PICKER_SKILLS, matchingSkillCount - renderedSkillCount)} 项
              </button>
            </div>
          ) : null}
        </div>
      </div>}
      </fieldset>

      {plan ? (
        <div className="install-plan">
          <div className="panel-head">
            <div>
              <span className="eyebrow">分发计划</span>
              <h3>
                {plan.slots.length} 个技能 · {result ? "已写入" : "等待确认"}
              </h3>
              {selectedPreset ? <p className="muted-small mono">{plan.targetId} · {plan.dest}</p> : null}
            </div>
            {result ? <StatusPill tone="ok">已写入</StatusPill> : <StatusPill tone="warn">尚未写入</StatusPill>}
          </div>
          <div className="plan-rows">
            {plan.slots.map((slot) => (
              <div className="plan-row" key={slot.skill}>
                <span className="mono">{slot.skill}</span>
                <StatusPill tone={slotActionTone(slot.action)}>{slotStateLabel(slot.state)}</StatusPill>
                <span className="muted-small">
                  {slot.action === "backup-and-replace"
                    ? slot.state === "managed"
                      ? "已被修改，先备份"
                      : "先备份"
                    : slot.action === "replace-symlink"
                      ? "只删链接"
                      : slot.action === "replace-managed"
                        ? "原地替换"
                        : "新建目录"}
                </span>
              </div>
            ))}
          </div>
          {plan.warnings.map((warning) => (
            <p className="muted-small" key={warning}>
              {warning}
            </p>
          ))}
          {result ? (
            <Callout tone={result.verification.filesInPlace ? "ok" : "warn"}>
              <p>
                {result.verification.filesInPlace
                  ? `校验通过 · ${result.verification.checked} 个文件一致`
                  : `文件校验失败：${result.verification.missing.length} 缺失、${result.verification.modified.length} 被修改。`}
              </p>
              {result.backups.length > 0 ? (
                <p>已备份 {result.backups.length} 个目录。</p>
              ) : null}
            </Callout>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

function slotStateLabel(state: InstallPlan["slots"][number]["state"]): string {
  switch (state) {
    case "create":
      return "新建";
    case "managed":
      return "受管";
    case "symlink":
      return "符号链接";
    case "unmanaged":
      return "未受管";
    default:
      return state;
  }
}

function slotActionTone(action: InstallPlan["slots"][number]["action"]): "ok" | "warn" | "danger" | "neutral" | "muted" {
  switch (action) {
    case "create":
      return "ok";
    case "replace-managed":
      return "neutral";
    case "replace-symlink":
      return "warn";
    case "backup-and-replace":
      return "danger";
    default:
      return "muted";
  }
}
