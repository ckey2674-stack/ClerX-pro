"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  FiCheck,
  FiDollarSign,
  FiEdit2,
  FiLoader,
  FiPlus,
  FiSave,
  FiTag,
  FiTrash2,
  FiX,
} from "react-icons/fi";
import { AdminNav } from "@/components/admin-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  CREDIT_VALUE_INR,
  GAME_DISPLAY_NAMES,
  GAME_PRODUCT_MAP,
  PRICING_GAMES,
  computeDiscountPercent,
  formatDurationLabel,
  roundCredits,
  type GamePricingPlan,
  type PricingGame,
} from "@shared/pricing";

interface AdminPricingResponse {
  success: boolean;
  version: number;
  updatedAt: string;
  creditValueInr: number;
  plans: GamePricingPlan[];
}

const DURATION_PRESETS = [1, 3, 7, 15, 30];

export default function AdminPricingPage() {
  const { toast } = useToast();
  const [selectedGameFilter, setSelectedGameFilter] = useState<"ALL" | PricingGame>("ALL");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<GamePricingPlan | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [planToDelete, setPlanToDelete] = useState<GamePricingPlan | null>(null);

  // Form state
  const [game, setGame] = useState<PricingGame>("FREE_FIRE");
  const [daysInput, setDaysInput] = useState<string>("1");
  const [labelInput, setLabelInput] = useState<string>("");
  const [marketPriceInput, setMarketPriceInput] = useState<string>("30");
  const [resellerPriceInput, setResellerPriceInput] = useState<string>("15");
  const [creditsInput, setCreditsInput] = useState<string>("1");
  const [creditsManuallyEdited, setCreditsManuallyEdited] = useState(false);
  const [isActiveInput, setIsActiveInput] = useState(true);

  const { data, isLoading } = useQuery<AdminPricingResponse>({
    queryKey: ["/api/admin/pricing"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 10000,
  });

  const plans = data?.plans || [];
  const creditRate = data?.creditValueInr ?? CREDIT_VALUE_INR;

  const upsertMutation = useMutation({
    mutationFn: async (payload: {
      id?: string;
      game: PricingGame;
      days: number;
      label: string;
      marketPriceInr: number;
      resellerCostInr: number;
      credits: number;
      isActive: boolean;
    }) => {
      if (payload.id) {
        return apiRequest("PUT", `/api/admin/pricing/${payload.id}`, {
          game: payload.game,
          days: payload.days,
          label: payload.label,
          marketPriceInr: payload.marketPriceInr,
          resellerCostInr: payload.resellerCostInr,
          credits: payload.credits,
          isActive: payload.isActive,
        });
      }
      return apiRequest("POST", "/api/admin/pricing", {
        game: payload.game,
        days: payload.days,
        label: payload.label,
        marketPriceInr: payload.marketPriceInr,
        resellerCostInr: payload.resellerCostInr,
        credits: payload.credits,
        isActive: payload.isActive,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pricing"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pricing"] });
      toast({
        title: editingPlan ? "Pricing Updated" : "Pricing Saved",
        description: "Live pricing updated for all resellers in real time.",
      });
      closeDialog();
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to save pricing",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ plan, nextActive }: { plan: GamePricingPlan; nextActive: boolean }) => {
      return apiRequest("PUT", `/api/admin/pricing/${plan._id}`, {
        isActive: nextActive,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pricing"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pricing"] });
      toast({ title: "Status Updated", description: "Plan availability synced in real time." });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest("DELETE", `/api/admin/pricing/${id}`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/pricing"] });
      queryClient.invalidateQueries({ queryKey: ["/api/pricing"] });
      toast({ title: "Plan Deleted", description: "Pricing tier removed in real time." });
      setDeleteConfirmOpen(false);
      setPlanToDelete(null);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingPlan(null);
  };

  const openCreateDialog = (presetGame?: PricingGame) => {
    const targetGame =
      presetGame ?? (selectedGameFilter === "ALL" ? "FREE_FIRE" : selectedGameFilter);
    setEditingPlan(null);
    setGame(targetGame);
    setDaysInput("1");
    setLabelInput("");
    setMarketPriceInput("30");
    setResellerPriceInput("15");
    setCreditsInput("1");
    setCreditsManuallyEdited(false);
    setIsActiveInput(true);
    setDialogOpen(true);
  };

  const openEditDialog = (plan: GamePricingPlan) => {
    setEditingPlan(plan);
    setGame(plan.game);
    setDaysInput(String(plan.days));
    setLabelInput(plan.label);
    setMarketPriceInput(String(plan.marketPriceInr));
    setResellerPriceInput(String(plan.resellerCostInr));
    setCreditsInput(String(plan.credits));
    setCreditsManuallyEdited(true);
    setIsActiveInput(plan.isActive);
    setDialogOpen(true);
  };

  const handleResellerPriceChange = (val: string) => {
    setResellerPriceInput(val);
    if (!creditsManuallyEdited) {
      const num = parseFloat(val);
      if (Number.isFinite(num) && num >= 0) {
        setCreditsInput(String(roundCredits(num / creditRate)));
      }
    }
  };

  const parsedDays = parseInt(daysInput, 10);
  const parsedMarket = parseFloat(marketPriceInput);
  const parsedReseller = parseFloat(resellerPriceInput);
  const parsedCredits = parseFloat(creditsInput);
  const previewDiscount = computeDiscountPercent(
    Number.isFinite(parsedMarket) ? parsedMarket : 0,
    Number.isFinite(parsedReseller) ? parsedReseller : 0
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isInteger(parsedDays) || parsedDays < 1 || parsedDays > 3650) {
      toast({
        title: "Invalid Duration",
        description: "Duration must be between 1 and 3650 days.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(parsedMarket) || parsedMarket < 0) {
      toast({
        title: "Invalid Price",
        description: "Price must be 0 or greater.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(parsedReseller) || parsedReseller < 0) {
      toast({
        title: "Invalid Reseller Price",
        description: "Reseller price must be 0 or greater.",
        variant: "destructive",
      });
      return;
    }
    if (!Number.isFinite(parsedCredits) || parsedCredits < 0) {
      toast({
        title: "Invalid Credits",
        description: "Credits cost must be 0 or greater.",
        variant: "destructive",
      });
      return;
    }

    upsertMutation.mutate({
      id: editingPlan?._id,
      game,
      days: parsedDays,
      label: labelInput.trim() || formatDurationLabel(parsedDays),
      marketPriceInr: parsedMarket,
      resellerCostInr: parsedReseller,
      credits: roundCredits(parsedCredits),
      isActive: isActiveInput,
    });
  };

  const visibleGames =
    selectedGameFilter === "ALL" ? PRICING_GAMES : ([selectedGameFilter] as const);

  const getGameBadgeClass = (g: PricingGame) => {
    if (g === "FREE_FIRE") return "bg-orange-500/10 text-orange-500 border-orange-500/30";
    if (g === "EVO_REBORN") return "bg-red-500/10 text-red-500 border-red-500/30";
    return "bg-blue-500/10 text-blue-500 border-blue-500/30";
  };

  return (
    <div className="min-h-screen bg-background pb-24">
      <header className="sticky top-0 z-40 bg-gradient-to-r from-card via-card/98 to-card backdrop-blur-xl border-b border-border/50 shadow-sm">
        <div className="px-4 py-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 via-emerald-500/80 to-green-600/70 flex items-center justify-center shadow-lg shadow-emerald-500/20">
                <FiDollarSign className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold">Game Pricing</h1>
                <p className="text-[10px] text-muted-foreground font-medium tracking-wide">
                  Per-game durations, MRP &amp; reseller rates · Live sync v{data?.version ?? 1}
                </p>
              </div>
            </div>
            <Button
              size="sm"
              className="rounded-xl shadow-sm"
              onClick={() => openCreateDialog()}
              data-testid="button-add-pricing"
            >
              <FiPlus className="h-4 w-4 mr-1" />
              Add Tier
            </Button>
          </div>
        </div>
      </header>

      <main className="p-4 space-y-5">
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            size="sm"
            variant={selectedGameFilter === "ALL" ? "default" : "outline"}
            onClick={() => setSelectedGameFilter("ALL")}
          >
            All Games
          </Button>
          {PRICING_GAMES.map((g) => (
            <Button
              key={g}
              size="sm"
              variant={selectedGameFilter === g ? "default" : "outline"}
              onClick={() => setSelectedGameFilter(g)}
            >
              {GAME_DISPLAY_NAMES[g]}
            </Button>
          ))}
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {[...Array(3)].map((_, idx) => (
              <Card key={idx}>
                <CardContent className="p-4">
                  <Skeleton className="h-24 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          visibleGames.map((g) => {
            const gamePlans = plans
              .filter((p) => p.game === g)
              .sort((a, b) => a.days - b.days);

            return (
              <Card key={g} className="border-border/60">
                <CardHeader className="pb-3 flex flex-row items-center justify-between gap-2 flex-wrap">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Badge variant="outline" className={getGameBadgeClass(g)}>
                        {GAME_DISPLAY_NAMES[g]}
                      </Badge>
                      <span className="text-xs font-normal text-muted-foreground">
                        {GAME_PRODUCT_MAP[g]}
                      </span>
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">
                      {gamePlans.length} tier{gamePlans.length === 1 ? "" : "s"} configured
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openCreateDialog(g)}
                    data-testid={`button-add-${g}`}
                  >
                    <FiPlus className="h-3.5 w-3.5 mr-1" />
                    Add {GAME_DISPLAY_NAMES[g]} Tier
                  </Button>
                </CardHeader>
                <CardContent className="space-y-2.5">
                  {gamePlans.length === 0 ? (
                    <div className="p-4 text-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">
                      No pricing tiers configured for {GAME_DISPLAY_NAMES[g]}.
                    </div>
                  ) : (
                    gamePlans.map((plan) => (
                      <div
                        key={plan._id || `${plan.game}-${plan.days}`}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl border border-border/60 bg-muted/20"
                        data-testid={`pricing-row-${plan.game}-${plan.days}`}
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm">{plan.label}</span>
                            <Badge variant="secondary" className="text-[10px]">
                              {plan.days}d
                            </Badge>
                            {plan.isActive ? (
                              <Badge className="text-[10px] bg-green-600">
                                <FiCheck className="h-2.5 w-2.5 mr-1" />
                                Active
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                <FiX className="h-2.5 w-2.5 mr-1" />
                                Disabled
                              </Badge>
                            )}
                            {plan.discountPercent > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] bg-emerald-500/10 text-emerald-500 border-emerald-500/30"
                              >
                                {plan.discountPercent}% off
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                            <span>
                              Price: <strong className="text-foreground">₹{plan.marketPriceInr}</strong>
                            </span>
                            <span>
                              Reseller:{" "}
                              <strong className="text-primary">₹{plan.resellerCostInr}</strong>
                            </span>
                            <span>
                              Credits:{" "}
                              <strong className="text-foreground">{plan.credits} Cr</strong>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <Switch
                            checked={plan.isActive}
                            disabled={toggleActiveMutation.isPending}
                            onCheckedChange={(checked) =>
                              toggleActiveMutation.mutate({ plan, nextActive: checked })
                            }
                            aria-label={`Toggle ${plan.game} ${plan.days}d active`}
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-blue-500"
                            onClick={() => openEditDialog(plan)}
                            data-testid={`button-edit-pricing-${plan.game}-${plan.days}`}
                          >
                            <FiEdit2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-destructive"
                            onClick={() => {
                              setPlanToDelete(plan);
                              setDeleteConfirmOpen(true);
                            }}
                            data-testid={`button-delete-pricing-${plan.game}-${plan.days}`}
                          >
                            <FiTrash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </main>

      <Dialog open={dialogOpen} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="max-w-[92vw] sm:max-w-md rounded-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FiTag className="h-4 w-4 text-primary" />
              {editingPlan ? "Edit Pricing Tier" : "Add / Update Pricing Tier"}
            </DialogTitle>
            <DialogDescription>
              Set duration, customer price, reseller price, and credit cost per game. Changes apply immediately in real time.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label>Game</Label>
              <Select
                value={game}
                onValueChange={(val) => setGame(val as PricingGame)}
              >
                <SelectTrigger className="h-10" data-testid="select-pricing-game">
                  <SelectValue placeholder="Select game" />
                </SelectTrigger>
                <SelectContent>
                  {PRICING_GAMES.map((g) => (
                    <SelectItem key={g} value={g}>
                      {GAME_DISPLAY_NAMES[g]} ({GAME_PRODUCT_MAP[g]})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Duration (Days)</Label>
              <div className="flex gap-1.5 flex-wrap pb-1">
                {DURATION_PRESETS.map((d) => (
                  <Button
                    key={d}
                    type="button"
                    size="sm"
                    variant={parsedDays === d ? "default" : "outline"}
                    className="h-7 px-2.5 text-xs"
                    onClick={() => {
                      setDaysInput(String(d));
                      if (!editingPlan) {
                        setLabelInput("");
                      }
                    }}
                  >
                    {d}d
                  </Button>
                ))}
              </div>
              <Input
                type="number"
                min={1}
                max={3650}
                step={1}
                value={daysInput}
                onChange={(e) => setDaysInput(e.target.value)}
                placeholder="e.g. 1, 7, 15, 30"
                data-testid="input-pricing-days"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Display Label (Optional)</Label>
              <Input
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder={
                  Number.isInteger(parsedDays) && parsedDays > 0
                    ? formatDurationLabel(parsedDays)
                    : "e.g. 15 Days"
                }
                maxLength={64}
                data-testid="input-pricing-label"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Price (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={marketPriceInput}
                  onChange={(e) => setMarketPriceInput(e.target.value)}
                  placeholder="30"
                  data-testid="input-pricing-market"
                />
              </div>

              <div className="space-y-1.5">
                <Label>Reseller Price (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={resellerPriceInput}
                  onChange={(e) => handleResellerPriceChange(e.target.value)}
                  placeholder="15"
                  data-testid="input-pricing-reseller"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Credits Cost</Label>
                <button
                  type="button"
                  className="text-[11px] text-primary hover:underline"
                  onClick={() => {
                    const num = parseFloat(resellerPriceInput);
                    if (Number.isFinite(num) && num >= 0) {
                      setCreditsInput(String(roundCredits(num / creditRate)));
                      setCreditsManuallyEdited(false);
                    }
                  }}
                >
                  Auto from ₹{creditRate}/credit
                </button>
              </div>
              <Input
                type="number"
                min={0}
                step="0.01"
                value={creditsInput}
                onChange={(e) => {
                  setCreditsManuallyEdited(true);
                  setCreditsInput(e.target.value);
                }}
                placeholder="1"
                data-testid="input-pricing-credits"
              />
              <p className="text-[11px] text-muted-foreground">
                Reseller discount preview: <strong>{previewDiscount}% off</strong> (₹
                {Number.isFinite(parsedReseller) ? parsedReseller : 0} vs MRP ₹
                {Number.isFinite(parsedMarket) ? parsedMarket : 0})
              </p>
            </div>

            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <Label className="text-sm font-medium">Active</Label>
                <p className="text-xs text-muted-foreground">
                  {isActiveInput
                    ? "Visible & selectable on Reseller panel"
                    : "Hidden from Reseller generation"}
                </p>
              </div>
              <Switch
                checked={isActiveInput}
                onCheckedChange={setIsActiveInput}
                data-testid="switch-pricing-active"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="outline" onClick={closeDialog}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={upsertMutation.isPending}
                data-testid="button-save-pricing"
              >
                {upsertMutation.isPending ? (
                  <>
                    <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <FiSave className="mr-2 h-4 w-4" />
                    Save Tier
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Pricing Tier</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete{" "}
              {planToDelete && (
                <strong className="text-foreground">
                  {GAME_DISPLAY_NAMES[planToDelete.game]} · {planToDelete.label}
                </strong>
              )}
              ? Resellers will immediately no longer be able to generate keys for this tier.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => planToDelete?._id && deleteMutation.mutate(planToDelete._id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <FiTrash2 className="mr-2 h-4 w-4" />
                  Delete
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AdminNav />
    </div>
  );
}
