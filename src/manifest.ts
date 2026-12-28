import { lazy } from "react";

import CollectPaymentSheet from "./components/overrides/CollectPaymentSheet";

const manifest = {
  plugin: "care_razorpay",
  routes: {},
  extends: [],
  components: {
    InvoiceRecordPaymentOptions: lazy(
      () => import("./components/pluggables/InvoiceRecordPaymentOptions")
    ),
    FacilityHomeActions: lazy(
      () => import("./components/pluggables/FacilityHomeActions")
    ),
  },
  navItems: [],
  encounterTabs: {},
  overrides: [
    {
      // care_fe's Collect payment sheet, which it registers under this name
      component: "PaymentReconciliationSheet",
      replacement: CollectPaymentSheet,
      description:
        "Razorpay methods beside Record payment in the Collect payment sheet",
    },
  ],
};

export default manifest;
