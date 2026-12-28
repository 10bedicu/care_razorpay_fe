import { TriangleAlertIcon } from "lucide-react";
import { Component, ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { PosSettingsPanel } from "@/components/pos-admin/PosSettingsPanel";
import { RazorpayAccountPanel } from "@/components/razorpay-account/RazorpayAccountPanel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePosConfig } from "@/hooks/usePosConfig";
import { I18NNAMESPACE } from "@/lib/constants";
import { posAccess } from "@/lib/pos/config";

type Tab = "account" | "pos";

type RazorpaySettingsSheetProps = {
  facilityId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * The facility's Razorpay setup, opened from the Configurations menu: the
 * linked account for payment links and QR codes, and, for those who manage
 * POS, the terminals and their credentials.
 */
export function RazorpaySettingsSheet({
  facilityId,
  open,
  onOpenChange,
}: RazorpaySettingsSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="lg" className="overflow-hidden">
        {/* Unmounted with the sheet: it loads, on the account tab, each time it opens. */}
        <RazorpaySettings
          facilityId={facilityId}
          onClose={() => onOpenChange(false)}
        />
      </SheetContent>
    </Sheet>
  );
}

// A panel left is hidden at once: Base UI keeps it shown, inert, until its
// exit ends (about a second), which would show both tabs and let the old
// body's scroll set the header.
const panelClassName =
  "flex min-h-0 flex-col data-hidden:hidden data-ending-style:hidden";

function RazorpaySettings({
  facilityId,
  onClose,
}: {
  facilityId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation(I18NNAMESPACE);
  const access = posAccess(usePosConfig(facilityId));
  const [tab, setTab] = useState<Tab>("account");
  // Once offered, the POS tab stays while the sheet is open. A refetch of a
  // failed config has no answer for a while, and rights can change; neither
  // may take the tab, or what was typed in it, away. Its panel says when the
  // rights are gone.
  const [posOffered, setPosOffered] = useState(false);
  if (access.showsAdmin && !posOffered) setPosOffered(true);
  const showsPos = posOffered || access.showsAdmin;
  // A tab once opened stays mounted, so switching back keeps what was typed.
  const [posOpened, setPosOpened] = useState(false);

  // The header compacts as its body scrolls. Each tab has a body of its own,
  // so the body a tab switch shows sets it again. It is found by its tab: the
  // panel being left stays unhidden until its exit has ended.
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current
      ?.querySelector(`[data-tab="${tab}"] [data-slot="sheet-body"]`)
      ?.dispatchEvent(new Event("scroll"));
  }, [tab]);

  return (
    <>
      <SheetHeader>
        <SheetTitle>{t("configure_razorpay")}</SheetTitle>
        <SheetDescription>
          {tab === "pos"
            ? t("pos_admin__settings_description")
            : t("configure_razorpay_account_description")}
        </SheetDescription>
      </SheetHeader>
      <Tabs
        ref={tabsRef}
        value={tab}
        onValueChange={(value) => {
          if (value !== "account" && value !== "pos") return;
          setTab(value);
          if (value === "pos") setPosOpened(true);
        }}
        className="min-h-0 flex-1 flex-col gap-0"
      >
        {showsPos && (
          <div className="shrink-0 px-4 pt-2">
            <TabsList variant="line" aria-label={t("configure_razorpay")}>
              <TabsTrigger value="account">
                {t("configure_razorpay__tab_account")}
              </TabsTrigger>
              <TabsTrigger value="pos">
                {t("configure_razorpay__tab_pos")}
              </TabsTrigger>
            </TabsList>
          </div>
        )}
        <TabsContent
          value="account"
          data-tab="account"
          keepMounted
          className={panelClassName}
          // without a tab list it is the sheet's content, not a tab panel
          {...(showsPos ? {} : { role: undefined, tabIndex: undefined })}
        >
          <RazorpayAccountPanel facilityId={facilityId} onClose={onClose} />
        </TabsContent>
        {showsPos && (
          <TabsContent
            value="pos"
            data-tab="pos"
            keepMounted={posOpened}
            className={panelClassName}
          >
            <PosPanelBoundary onClose={onClose}>
              <PosSettingsPanel facilityId={facilityId} onClose={onClose} />
            </PosPanelBoundary>
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

/**
 * Keeps a fault in the POS tab to that tab: the account tab keeps working.
 * It resets when the sheet is opened again.
 */
class PosPanelBoundary extends Component<
  { children: ReactNode; onClose: () => void },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <PosPanelFailed onClose={this.props.onClose} />
    ) : (
      this.props.children
    );
  }
}

function PosPanelFailed({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation(I18NNAMESPACE);
  return (
    <>
      <SheetBody>
        <Alert variant="destructive" role="alert">
          <TriangleAlertIcon aria-hidden="true" />
          <AlertDescription>{t("pos_admin__unavailable")}</AlertDescription>
        </Alert>
      </SheetBody>
      <SheetFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("close")}
        </Button>
      </SheetFooter>
    </>
  );
}
