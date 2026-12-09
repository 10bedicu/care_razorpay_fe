import { FC, useState } from "react";
import { SettingsIcon } from "lucide-react";
import { useTranslation } from "react-i18next";

import { RazorpayScope } from "@/components/RazorpayScope";
import { HostMenuItem } from "@/components/common/HostMenuItem";
import { RazorpaySettingsSheet } from "@/components/razorpay-settings/RazorpaySettingsSheet";
import { I18NNAMESPACE } from "@/lib/constants";
import { Facility } from "@/types/facility";
import { WithMeta } from "@/types/meta";

type FacilityHomeActionsProps = {
  facility: Facility;
  className?: string;
};

const FacilityHomeActions: FC<WithMeta<FacilityHomeActionsProps>> = ({
  facility,
}) => {
  const { t } = useTranslation(I18NNAMESPACE);
  const [open, setOpen] = useState(false);

  if (!facility) {
    return null;
  }

  return (
    <RazorpayScope>
      {/* One row in the host's "Configurations" menu: account and POS. */}
      <HostMenuItem onClick={() => setOpen(true)}>
        <SettingsIcon className="text-muted-foreground" aria-hidden="true" />
        {t("configure_razorpay")}
      </HostMenuItem>
      <RazorpaySettingsSheet
        facilityId={facility.id}
        open={open}
        onOpenChange={setOpen}
      />
    </RazorpayScope>
  );
};

export default FacilityHomeActions;
