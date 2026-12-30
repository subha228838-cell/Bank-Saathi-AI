"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, CheckCircle2, Info, Search } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { ListenButton } from "@/components/ui/ListenButton";
import { LoadingCard, PendingNoticeBanner } from "@/components/states/StateBanner";
import { fetchBankBranches, fetchBanks } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { saveSelectedBank } from "@/lib/storage";
import type { BankItem, BranchItem } from "@/lib/types";

/** WF 03 — Optional Bank Selection (matches en_03_bank_selection/screen.png) */
export default function BankSelectionPage() {
  const router = useRouter();
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [banks, setBanks] = useState<BankItem[]>([]);
  const [selectedForBranch, setSelectedForBranch] = useState<BankItem | null>(null);
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      fetchBanks(query)
        .then((data) => {
          if (!active) return;
          setBanks(data);
          setOffline(false);
        })
        .catch(() => {
          if (!active) return;
          setBanks([]);
          setOffline(true);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 150);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const chooseGeneral = () => {
    saveSelectedBank(null, null);
    router.push("/home");
  };

  const chooseBank = async (bank: BankItem) => {
    try {
      const br = await fetchBankBranches(bank.id);
      if (br.length > 0) {
        setSelectedForBranch(bank);
        setBranches(br);
        return;
      }
    } catch {
      // Fallback to bank-only selection
    }
    saveSelectedBank(bank.id, bank.name, null, null);
    router.push("/home");
  };

  const chooseBranch = (branch: BranchItem | null) => {
    if (!selectedForBranch) return;
    saveSelectedBank(
      selectedForBranch.id,
      selectedForBranch.name,
      branch?.id ?? null,
      branch?.name ?? null
    );
    router.push("/home");
  };

  return (
    <AppShell maxWidthClass="max-w-md lg:max-w-2xl">
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-headline-lg text-on-surface">{t.banks.title}</h1>
          <ListenButton text={`${t.banks.title}. ${t.banks.intro}`} />
        </div>

        {/* Primary skip option (BR-1) */}
        <section className="rounded-lg border-2 border-primary bg-surface-container-low p-5 space-y-3">
          <p className="text-body-md font-medium text-primary">{t.banks.intro}</p>
          <button
            type="button"
            onClick={chooseGeneral}
            className="touch-target w-full inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 text-label-lg text-on-primary hover:bg-primary-container"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{t.banks.skipCta}</span>
          </button>
        </section>

        {/* Optional search */}
        <div className="relative">
          <Search
            className="w-5 h-5 text-on-surface-variant absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.banks.searchPlaceholder}
            aria-label={t.banks.searchPlaceholder}
            className="touch-target w-full rounded-md border-2 border-outline bg-surface-container-lowest pl-12 pr-4 text-body-md text-on-surface placeholder:text-on-surface-variant"
          />
        </div>

        {offline && <PendingNoticeBanner>{t.common.offlineBanner}</PendingNoticeBanner>}

        {/* Optional verified branch selector when bank has verified branches (FR-13, BR-5) */}
        {selectedForBranch && (
          <section className="rounded-lg border-2 border-done bg-surface-container-lowest p-5 space-y-3">
            <h2 className="text-headline-md text-primary">{selectedForBranch.name}</h2>
            <div className="space-y-2.5">
              {branches.map((br) => (
                <button
                  key={br.id}
                  type="button"
                  onClick={() => chooseBranch(br)}
                  className="touch-target w-full rounded-md border-2 border-done bg-done-container/40 px-4 py-3 text-left font-bold text-on-done-container hover:bg-done-container"
                >
                  <p>{br.name}</p>
                  {br.address && <p className="text-[15px] font-normal">{br.address}</p>}
                </button>
              ))}
              <button
                type="button"
                onClick={() => chooseBranch(null)}
                className="touch-target w-full rounded-md border-2 border-outline bg-surface-container-lowest px-4 text-label-md font-bold"
              >
                {t.banks.skipCta}
              </button>
            </div>
          </section>
        )}

        {/* Bank list — intentionally NO bank logos (SRS Sec 2.7) */}
        {loading ? (
          <LoadingCard title={t.common.loading} hint={t.common.loadingHint} />
        ) : banks.length === 0 ? (
          <PendingNoticeBanner>{t.banks.noResults}</PendingNoticeBanner>
        ) : (
          <div className="space-y-3">
            {banks.map((bank) => (
              <button
                key={bank.id}
                type="button"
                onClick={() => chooseBank(bank)}
                className="touch-target w-full flex items-center justify-between gap-3 rounded-lg border-2 border-outline bg-surface-container-lowest px-4 py-3.5 text-left hover:border-primary hover:bg-surface-container-low transition-colors"
              >
                <span className="text-label-lg text-on-surface">{bank.name}</span>
                {bank.has_verified_procedures ? (
                  <span className="inline-flex items-center gap-1.5 rounded border border-done bg-done-container px-2.5 py-1 text-[16px] font-bold text-on-done-container shrink-0">
                    <BadgeCheck className="w-4 h-4 text-done" aria-hidden="true" />
                    <span>{t.banks.verifiedBadge}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded border border-pending bg-pending-container px-2.5 py-1 text-[16px] font-bold text-on-pending-container shrink-0">
                    <Info className="w-4 h-4 text-pending" aria-hidden="true" />
                    <span>{t.banks.commonBadge}</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        <p className="text-[16px] font-medium text-on-surface-variant leading-relaxed">
          {t.banks.noLogosNote}
        </p>
      </div>
    </AppShell>
  );
}
