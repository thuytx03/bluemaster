import { History, Send } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { PageInviterHistory } from "src/modules/automation/components/page-inviter/PageInviterHistory"
import { PageInviterRunView } from "src/modules/automation/components/page-inviter/PageInviterRunView"
import {
  AudienceSection,
  StartSection
} from "src/modules/automation/components/page-inviter/PageInviterSettings"
import { PageTargetsSection } from "src/modules/automation/components/page-inviter/PageTargetsSection"
import { resolveEngine, usePageInviter } from "src/modules/automation/hooks/usePageInviter"
import { Spinner, Tabs } from "src/modules/shared/ui"

export function PageInviterPanel() {
  const { t } = useTranslation()
  const inviter = usePageInviter()
  const [tab, setTab] = useState("run")
  const [invitable, setInvitable] = useState<Set<string> | null>(null)
  const { config, setConfig } = inviter

  if (!config)
    return (
      <div className="bm-flex bm-justify-center bm-py-8">
        <Spinner size={18} />
      </div>
    )

  const busy = inviter.runState !== "idle"
  const runnable = config.pages.filter((p) => {
    const e = resolveEngine(config, p)
    return e === "api" || e === "dom"
  })

  const setup = busy ? (
    <PageInviterRunView
      config={config}
      runState={inviter.runState}
      progress={inviter.progress}
      logs={inviter.logs}
      statusMsg={inviter.statusMsg}
      countdown={inviter.countdown}
      stopReason={inviter.stopReason}
      onPause={inviter.pause}
      onResume={inviter.resume}
      onStop={inviter.stop}
      onReset={inviter.reset}
    />
  ) : (
    <div className="bm-flex bm-flex-col bm-gap-3">
      <PageTargetsSection config={config} onChange={(update) => setConfig((prev) => ({ ...prev, pages: update(prev.pages) }))} />
      <AudienceSection
        audience={config.audience}
        engine={config.engine}
        pages={config.pages}
        onChange={(update) => setConfig((prev) => ({ ...prev, audience: update(prev.audience) }))}
        onInvitable={setInvitable}
      />
      <StartSection
        config={config}
        invitable={config.audience.source === "list" ? invitable : null}
        todayCount={inviter.todayCount}
        runnableCount={runnable.length}
        onEngine={(engine) => setConfig((prev) => ({ ...prev, engine }))}
        onSafety={(safety) => setConfig((prev) => ({ ...prev, safety }))}
        onStart={() => inviter.run(config)}
      />
    </div>
  )

  return (
    <Tabs
      variant="underline"
      activeKey={tab}
      onChange={setTab}
      items={[
        { key: "run", label: t("page_inviter_tab_run"), icon: <Send size={14} />, content: setup },
        { key: "history", label: t("page_inviter_tab_history"), icon: <History size={14} />, content: <PageInviterHistory key={String(busy)} /> }
      ]}
    />
  )
}
