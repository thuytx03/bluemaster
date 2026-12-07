import { MessageSquareX } from "lucide-react"
import { useTranslation } from "react-i18next"

import { MessageCleanerPanel } from "src/modules/content/components/message-cleaner/MessageCleanerPanel"
import FbToolPage from "src/modules/facebook/components/FbToolPage"

export default function MessageCleanerPage() {
  const { t } = useTranslation()
  return (
    <FbToolPage
      title={t("message_cleaner_title")}
      description={t("message_cleaner_description")}
      icon={<MessageSquareX size={18} />}
      hideDelayConfig>
      <MessageCleanerPanel />
    </FbToolPage>
  )
}
