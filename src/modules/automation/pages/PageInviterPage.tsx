import { UserPlus } from "lucide-react"
import { useTranslation } from "react-i18next"

import { PageInviterPanel } from "src/modules/automation/components/page-inviter/PageInviterPanel"
import FbToolPage from "src/modules/facebook/components/FbToolPage"

export default function PageInviterPage() {
  const { t } = useTranslation()

  return (
    <FbToolPage
      title={t("page_inviter_title")}
      description={t("page_inviter_description")}
      icon={<UserPlus size={18} />}
      hideDelayConfig>
      <PageInviterPanel />
    </FbToolPage>
  )
}
