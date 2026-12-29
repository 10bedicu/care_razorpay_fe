import { lazy } from "react";

import CollectPaymentSheet from "./components/overrides/CollectPaymentSheet";
import { overridePriority } from "./lib/overrideChain";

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
      // It adds to the sheet, so it goes above a plug that replaces it: that
      // plug's sheet is then the one the menu is added to.
      priority: overridePriority(window),
    },
  ],
};

export default manifest;
