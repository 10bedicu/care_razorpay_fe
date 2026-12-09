import { SearchIcon } from "lucide-react";
import { Ref, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { FormControl } from "@/components/ui/form";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { I18NNAMESPACE } from "@/lib/constants";
import {
  posLocationLabel,
  toPosLocation,
  withCurrentLocation,
} from "@/lib/pos/location";
import { PosLocation } from "@/types/pos";

import {
  useDebouncedValue,
  usePosLocations,
  useUserRetry,
} from "@/components/pos-admin/queries";

/** The select's value for "No location"; Base UI's select has no empty value. */
const NONE = "none";
const SEARCH_DELAY_MS = 300;

type PosLocationSelectProps = {
  facilityId: string;
  /** A location id, or "" for none. */
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  /** The terminal's location: offered even when the list lacks it. */
  current: PosLocation | null;
  /** The trigger, for react-hook-form to focus it on an error. */
  ref?: Ref<HTMLButtonElement>;
};

/**
 * The terminal's location: "No location", or one of the facility's
 * locations the user may list (the host's location API returns no others).
 * Past the first page a name search appears. Render inside a `FormItem`:
 * the trigger is the field's `FormControl`.
 */
export function PosLocationSelect({
  facilityId,
  value,
  onValueChange,
  onBlur,
  current,
  ref,
}: PosLocationSelectProps) {
  const { t } = useTranslation(I18NNAMESPACE);
  const searchId = useId();
  const [search, setSearch] = useState("");
  const typed = search.trim();
  const debounced = useDebouncedValue(typed, SEARCH_DELAY_MS);
  // Enter searches at once, without waiting for the pause
  const [entered, setEntered] = useState<string | null>(null);
  const name = entered === typed ? entered : debounced;
  const [listOpen, setListOpen] = useState(false);
  const locations = usePosLocations(facilityId, name);
  const { retrying, retry } = useUserRetry(locations.refetch);
  // the location picked here, so its label survives a later search
  const [picked, setPicked] = useState<PosLocation | null>(null);

  const listed = locations.data?.results;
  const options = useMemo(() => {
    const found = (listed ?? []).map(toPosLocation);
    return withCurrentLocation(
      withCurrentLocation(found, picked?.id === value ? picked : null),
      current
    );
  }, [listed, picked, value, current]);

  const truncated =
    !!locations.data && locations.data.count > locations.data.results.length;
  const searching = typed !== "";

  return (
    <div className="flex flex-col gap-2">
      {(truncated || searching) && (
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            id={searchId}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              // The box sits in the terminal form, where Enter would save
              // the terminal before a location is picked: open the list.
              if (event.key !== "Enter") return;
              event.preventDefault();
              setEntered(typed);
              setListOpen(true);
            }}
            placeholder={t("pos_admin__location_search")}
            aria-label={t("pos_admin__location_search")}
            autoComplete="off"
          />
        </InputGroup>
      )}
      <Select
        open={listOpen}
        onOpenChange={setListOpen}
        value={value || NONE}
        onValueChange={(next) => {
          const location = options.find((option) => option.id === next);
          setPicked(location ?? null);
          onValueChange(next === NONE ? "" : next);
        }}
      >
        <FormControl>
          <SelectTrigger ref={ref} className="w-full" onBlur={onBlur}>
            <SelectValue />
          </SelectTrigger>
        </FormControl>
        <SelectContent>
          <SelectItem value={NONE}>{t("pos_admin__no_location")}</SelectItem>
          {options.map((location) => (
            <SelectItem key={location.id} value={location.id}>
              {posLocationLabel(location)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p
        role="status"
        className="text-sm text-muted-foreground"
        data-slot="location-status"
      >
        {locations.isLoading
          ? t("pos_admin__locations_loading")
          : locations.data && searching && listed?.length === 0
            ? t("pos_admin__locations_no_match")
            : truncated
              ? t("pos_admin__locations_truncated", {
                  shown: String(locations.data!.results.length),
                  total: String(locations.data!.count),
                })
              : locations.data && searching && name === typed
                ? t("pos_admin__locations_found", {
                    total: String(locations.data.count),
                  })
                : null}
      </p>
      {locations.isError && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          <span>{t("pos_admin__locations_load_failed")}</span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            loading={retrying}
            onClick={retry}
          >
            {t("retry")}
          </Button>
        </div>
      )}
    </div>
  );
}
