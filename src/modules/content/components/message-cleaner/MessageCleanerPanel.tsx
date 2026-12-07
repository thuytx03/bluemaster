import { History, Trash2 } from "lucide-react"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { ChatSelectSection } from "src/modules/content/components/message-cleaner/ChatSelectSection"
import { CleanerHistory } from "src/modules/content/components/message-cleaner/CleanerHistory"
import { CleanerRunView } from "src/modules/content/components/message-cleaner/CleanerRunView"
import { CleanerActionSection, CleanerStartSection } from "src/modules/content/components/message-cleaner/CleanerSettings"
import { useMessageCleaner } from "src/modules/content/hooks/useMessageCleaner"
import { filterCleanerThreads, splitByReach } from "src/modules/content/utils/message-cleaner.util"
import { Spinner, Tabs } from "src/modules/shared/ui"

export function MessageCleanerPanel() {
  const { t } = useTranslation()
  const cleaner = useMessageCleaner()
  const [tab, setTab] = useState("run")
  const { config, setConfig } = cleaner

  // the chats that will be processed: ticked, still matching the filters, not protected,
  // and in the chat list open on the page (main or Archived chats)
  const reach = useMemo(() => {
    const picked = config
      ? filterCleanerThreads(cleaner.threads, config.filters, config.protectedIds).filter((x) => cleaner.selected.has(x.id))
      : []
    return splitByReach(picked, config?.action ?? "archive", cleaner.view.archived)
  }, [cleaner.threads, cleaner.selected, config, cleaner.view.archived])
  const targets = reach.reachable

  if (!config)
    return (
      <div className="bm-flex bm-justify-center bm-py-8">
        <Spinner size={18} />
      </div>
    )

  const busy = cleaner.runState !== "idle"
  const runTab = busy ? (
    <CleanerRunView
      runState={cleaner.runState}
      progress={cleaner.progress}
      logs={cleaner.logs}
      statusMsg={cleaner.statusMsg}
      stopReason={cleaner.stopReason}
      dailyCap={config.safety.dailyCap}
      onPause={cleaner.pause}
      onResume={cleaner.resume}
      onStop={cleaner.stop}
      onReset={cleaner.reset}
    />
  ) : (
    <div className="bm-flex bm-flex-col bm-gap-3">
      <ChatSelectSection
        config={config}
        threads={cleaner.threads}
        loading={cleaner.loading}
        loadError={cleaner.loadError}
        pageSkipped={cleaner.pageSkipped}
        selected={cleaner.selected}
        onLoad={cleaner.loadThreads}
        onSelect={cleaner.setSelected}
        onConfig={setConfig}
      />
      <CleanerActionSection config={config} onConfig={setConfig} />
      <CleanerStartSection
        config={config}
        targets={targets}
        todayCount={cleaner.todayCount}
        onMessagesPage={cleaner.view.onMessagesPage}
        viewingArchived={cleaner.view.archived}
        otherListCount={reach.otherList.length}
        alreadyArchivedCount={reach.alreadyArchived.length}
        onSafety={(safety) => setConfig((prev) => ({ ...prev, safety }))}
        onStart={() => cleaner.run(config, targets)}
      />
    </div>
  )

  return (
    <Tabs
      variant="underline"
      activeKey={tab}
      onChange={setTab}
      items={[
        { key: "run", label: t("message_cleaner_tab_run"), icon: <Trash2 size={14} />, content: runTab },
        { key: "history", label: t("page_inviter_tab_history"), icon: <History size={14} />, content: <CleanerHistory key={String(busy)} /> }
      ]}
    />
  )
}
