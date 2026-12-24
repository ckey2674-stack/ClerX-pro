"use client";

import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  FiKey,
  FiLoader,
  FiCopy,
  FiCheck,
  FiMinus,
  FiPlus,
  FiAlertCircle,
  FiZap,
  FiDollarSign,
  FiUser,
  FiPackage,
} from "react-icons/fi";
import { ResellerNav } from "@/components/reseller-nav";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useResellerAuth } from "@/lib/auth";
import { useResellerWebSocket } from "@/hooks/use-reseller-websocket";
import {
  insertKeySchema,
  insertUserCredentialSchema,
  type InsertKey,
  type InsertUserCredential,
} from "@shared/schema";
import {
  PRODUCTS,
  DEFAULT_PRODUCT,
  ALLOWED_EXPIRY_DAYS,
  RESELLER_PRICING_PLANS,
  calculatePlanCost,
  roundCredits,
  type GamePricingPlan,
} from "@shared/pricing";
import { ResellerRoute } from "@/components/route-guards";

interface PricingApiResponse {
  success: boolean;
  version: number;
  updatedAt: string;
  creditValueInr: number;
  plans: GamePricingPlan[];
}

interface GeneratedKey {
  keyValue: string;
  product?: string;
  game: string;
  deviceLimit: number;
  expiryDays: number;
}

interface GeneratedCredential {
  username: string;
  password: string;
  product?: string;
  game: string;
  deviceLimit: number;
  expiryDays: number;
}

type AuthType = "key" | "userpass";

function ResellerGenerateContent() {
  const { toast } = useToast();
  const { reseller, updateCredits } = useResellerAuth();
  const [authType, setAuthType] = useState<AuthType>("key");
  const [generatedKeys, setGeneratedKeys] = useState<GeneratedKey[]>([]);
  const [generatedCredentials, setGeneratedCredentials] = useState<GeneratedCredential[]>([]);
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

  useResellerWebSocket();

  const { data: currentCredits } = useQuery<{ credits: number }>({
    queryKey: ["/api/reseller/credits"],
  });

  const { data: pricingData } = useQuery<PricingApiResponse>({
    queryKey: ["/api/pricing"],
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 5000,
  });

  const keyForm = useForm<InsertKey>({
    resolver: zodResolver(insertKeySchema),
    defaultValues: {
      product: DEFAULT_PRODUCT,
      game: "FREE_FIRE",
      deviceLimit: 1,
      expiryDays: 1,
      numberOfKeys: 1,
      customKey: "",
    },
  });

  const credentialForm = useForm<InsertUserCredential>({
    resolver: zodResolver(insertUserCredentialSchema),
    defaultValues: {
      product: DEFAULT_PRODUCT,
      game: "FREE_FIRE",
      deviceLimit: 1,
      expiryDays: 1,
      numberOfCredentials: 1,
      customUsername: "",
      customPassword: "",
    },
  });

  const keyGame = keyForm.watch("game");
  const numberOfKeys = keyForm.watch("numberOfKeys");
  const keyExpiryDays = keyForm.watch("expiryDays");
  const credGame = credentialForm.watch("game");
  const numberOfCredentials = credentialForm.watch("numberOfCredentials");
  const credExpiryDays = credentialForm.watch("expiryDays");

  const getFallbackPlansForGame = (g: "FREE_FIRE" | "EVO_REBORN"): GamePricingPlan[] =>
    ALLOWED_EXPIRY_DAYS.map((d) => ({
      game: g,
      days: d,
      label: RESELLER_PRICING_PLANS[d].label,
      marketPriceInr: RESELLER_PRICING_PLANS[d].marketPriceInr,
      resellerCostInr: RESELLER_PRICING_PLANS[d].resellerCostInr,
      credits: RESELLER_PRICING_PLANS[d].credits,
      discountPercent: RESELLER_PRICING_PLANS[d].discountPercent,
      isActive: true,
    }));

  const keyPlans = useMemo(() => {
    if (pricingData?.plans) {
      return pricingData.plans
        .filter((p) => p.game === keyGame && p.isActive)
        .sort((a, b) => a.days - b.days);
    }
    return getFallbackPlansForGame(keyGame);
  }, [pricingData, keyGame]);

  const credPlans = useMemo(() => {
    if (pricingData?.plans) {
      return pricingData.plans
        .filter((p) => p.game === credGame && p.isActive)
        .sort((a, b) => a.days - b.days);
    }
    return getFallbackPlansForGame(credGame);
  }, [pricingData, credGame]);

  useEffect(() => {
    if (keyPlans.length > 0 && !keyPlans.some((p) => p.days === keyExpiryDays)) {
      keyForm.setValue("expiryDays", keyPlans[0].days);
    }
  }, [keyPlans, keyExpiryDays, keyForm]);

  useEffect(() => {
    if (credPlans.length > 0 && !credPlans.some((p) => p.days === credExpiryDays)) {
      credentialForm.setValue("expiryDays", credPlans[0].days);
    }
  }, [credPlans, credExpiryDays, credentialForm]);

  const selectedKeyPlan = keyPlans.find((p) => p.days === keyExpiryDays) ?? keyPlans[0] ?? null;
  const selectedCredPlan = credPlans.find((p) => p.days === credExpiryDays) ?? credPlans[0] ?? null;

  const credits = roundCredits(currentCredits?.credits ?? reseller?.credits ?? 0);
  const keyCost = selectedKeyPlan
    ? calculatePlanCost(selectedKeyPlan, numberOfKeys || 1)
    : null;
  const credCost = selectedCredPlan
    ? calculatePlanCost(selectedCredPlan, numberOfCredentials || 1)
    : null;

  const generateKeyMutation = useMutation({
    mutationFn: async (data: InsertKey) => {
      return apiRequest<{ keys: GeneratedKey[]; creditsUsed: number; remainingCredits: number }>(
        "POST",
        "/api/reseller/keys/generate",
        data
      );
    },
    onSuccess: (data) => {
      setGeneratedKeys(data.keys);
      setGeneratedCredentials([]);
      updateCredits(data.remainingCredits);
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/credits"] });
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/keys"] });
      toast({
        title: "Keys Generated",
        description: `Successfully generated ${data.keys.length} key(s) (${data.creditsUsed} credits used)`,
      });
      keyForm.reset({
        product: keyForm.getValues("product"),
        game: keyForm.getValues("game"),
        deviceLimit: 1,
        expiryDays: selectedKeyPlan?.days ?? 1,
        numberOfKeys: 1,
        customKey: "",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Generation Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const generateCredentialMutation = useMutation({
    mutationFn: async (data: InsertUserCredential) => {
      return apiRequest<{
        credentials: GeneratedCredential[];
        creditsUsed: number;
        remainingCredits: number;
      }>("POST", "/api/reseller/credentials/generate", data);
    },
    onSuccess: (data) => {
      setGeneratedCredentials(data.credentials);
      setGeneratedKeys([]);
      updateCredits(data.remainingCredits);
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/credits"] });
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/credentials"] });
      toast({
        title: "Credentials Generated",
        description: `Successfully generated ${data.credentials.length} credential(s) (${data.creditsUsed} credits used)`,
      });
      credentialForm.reset({
        product: credentialForm.getValues("product"),
        game: credentialForm.getValues("game"),
        deviceLimit: 1,
        expiryDays: selectedCredPlan?.days ?? 1,
        numberOfCredentials: 1,
        customUsername: "",
        customPassword: "",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Generation Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const copyItem = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedItem(text);
    setTimeout(() => setCopiedItem(null), 2000);
    toast({ title: "Copied", description: "Copied to clipboard" });
  };

  const copyAllKeys = async () => {
    const allKeys = generatedKeys.map((k) => k.keyValue).join("\n");
    await navigator.clipboard.writeText(allKeys);
    toast({ title: "Copied", description: "All keys copied to clipboard" });
  };

  const copyAllCredentials = async () => {
    const allCreds = generatedCredentials.map((c) => `${c.username}:${c.password}`).join("\n");
    await navigator.clipboard.writeText(allCreds);
    toast({ title: "Copied", description: "All credentials copied to clipboard" });
  };

  const onKeySubmit = (data: InsertKey) => {
    const plan = keyPlans.find((p) => p.days === data.expiryDays);
    if (!plan) {
      toast({
        title: "Plan Unavailable",
        description: `No active pricing tier for ${data.expiryDays}d on ${data.game}`,
        variant: "destructive",
      });
      return;
    }
    const { totalCredits } = calculatePlanCost(plan, data.numberOfKeys || 1);
    if (totalCredits > credits) {
      toast({
        title: "Insufficient Credits",
        description: `You need ${totalCredits} credits but only have ${credits}`,
        variant: "destructive",
      });
      return;
    }
    generateKeyMutation.mutate(data);
  };

  const onCredentialSubmit = (data: InsertUserCredential) => {
    const plan = credPlans.find((p) => p.days === data.expiryDays);
    if (!plan) {
      toast({
        title: "Plan Unavailable",
        description: `No active pricing tier for ${data.expiryDays}d on ${data.game}`,
        variant: "destructive",
      });
      return;
    }
    const { totalCredits } = calculatePlanCost(
      plan,
      data.numberOfCredentials || 1
    );
    if (totalCredits > credits) {
      toast({
        title: "Insufficient Credits",
        description: `You need ${totalCredits} credits but only have ${credits}`,
        variant: "destructive",
      });
      return;
    }
    generateCredentialMutation.mutate(data);
  };

  const handleAuthTypeChange = (type: AuthType) => {
    setAuthType(type);
    setGeneratedKeys([]);
    setGeneratedCredentials([]);
  };

  const renderPricingSummary = (
    cost: ReturnType<typeof calculatePlanCost> | null,
    qty: number
  ) => {
    if (!cost) {
      return (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
          No active pricing tiers configured for this game. Ask admin to enable a tier.
        </div>
      );
    }
    return (
      <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-1.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Reseller Rate ({cost.discountPercent}% off)</span>
          <span className="font-semibold text-primary">
            {cost.unitCredits} Credit{cost.unitCredits !== 1 ? "s" : ""} (₹{cost.unitResellerInr}) / key
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-muted-foreground">Market Value ({qty}×)</span>
          <span className="text-muted-foreground line-through">₹{cost.totalMarketInr}</span>
        </div>
        <div className="flex items-center justify-between border-t border-primary/15 pt-1.5">
          <span className="font-medium text-foreground">Total Cost</span>
          <span className="font-bold text-sm text-primary">
            {cost.totalCredits} Credit{cost.totalCredits !== 1 ? "s" : ""} (₹{cost.totalResellerInr}) · Save ₹{cost.savingsInr}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 z-40 bg-gradient-to-r from-primary/10 via-primary/5 to-background border-b border-primary/20 backdrop-blur-sm">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-gradient-to-br from-green-500 to-emerald-600 shadow-lg shadow-green-500/25">
                <FiZap className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-foreground">Generate</h1>
                <p className="text-xs text-muted-foreground">Create ClerX Pro root &amp; ClerX Evo licenses</p>
              </div>
            </div>
            <div className="relative">
              <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-primary to-primary/80 text-primary-foreground shadow-lg shadow-primary/30 shine-effect">
                <FiDollarSign className="h-4 w-4" />
                <span className="font-bold text-sm">{credits}</span>
                <span className="text-xs opacity-90">Credits</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="p-4 space-y-4">
        {credits === 0 && (
          <Card className="border-yellow-500/30 bg-yellow-500/5">
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <FiAlertCircle className="h-5 w-5 text-yellow-500" />
                <div>
                  <p className="text-sm font-medium">No Credits Available</p>
                  <p className="text-xs text-muted-foreground">Contact admin to add credits</p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex gap-2 p-1 bg-muted/50 rounded-lg">
          <Button
            variant={authType === "key" ? "default" : "ghost"}
            className="flex-1 h-10"
            onClick={() => handleAuthTypeChange("key")}
            data-testid="toggle-key-auth"
          >
            <FiKey className="h-4 w-4 mr-2" />
            License Keys
          </Button>
          <Button
            variant={authType === "userpass" ? "default" : "ghost"}
            className="flex-1 h-10"
            onClick={() => handleAuthTypeChange("userpass")}
            data-testid="toggle-userpass-auth"
          >
            <FiUser className="h-4 w-4 mr-2" />
            User-Pass
          </Button>
        </div>

        {authType === "key" ? (
          <Card className="border-primary/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <FiKey className="h-4 w-4 text-primary" />
                Key Configuration
              </CardTitle>
              <CardDescription>Configure and generate new license keys</CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...keyForm}>
                <form onSubmit={keyForm.handleSubmit(onKeySubmit)} className="space-y-4">
                  <FormField
                    control={keyForm.control}
                    name="product"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Product</FormLabel>
                        <Select
                          onValueChange={(val) => {
                            field.onChange(val);
                            keyForm.setValue("game", val === "ClerX Evo" ? "EVO_REBORN" : "FREE_FIRE", {
                              shouldValidate: true,
                            });
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-product">
                              <SelectValue placeholder="Select product" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {PRODUCTS.map((product) => (
                              <SelectItem key={product} value={product}>
                                {product}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          ClerX Pro root → FREE FIRE · ClerX Evo → EVO REBORN
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={keyForm.control}
                    name="game"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Game</FormLabel>
                        <Select
                          onValueChange={(val) => {
                            field.onChange(val);
                            keyForm.setValue(
                              "product",
                              val === "EVO_REBORN" ? "ClerX Evo" : "ClerX Pro root",
                              { shouldValidate: true }
                            );
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-game">
                              <SelectValue placeholder="Select game" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="FREE_FIRE">FREE FIRE</SelectItem>
                            <SelectItem value="EVO_REBORN">EVO REBORN</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={keyForm.control}
                    name="deviceLimit"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Device Limit</FormLabel>
                        <Select
                          onValueChange={(val) => field.onChange(parseInt(val, 10))}
                          value={field.value?.toString()}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-device-limit">
                              <SelectValue placeholder="Select device limit" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="1">1 Device</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          Single device binding per key
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={keyForm.control}
                    name="expiryDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Expiry Duration</FormLabel>
                        <Select
                          onValueChange={(val) => field.onChange(parseInt(val, 10))}
                          value={field.value?.toString()}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-expiry">
                              <SelectValue placeholder="Select expiry" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent className="w-[var(--radix-select-trigger-width)]">
                            {keyPlans.map((plan) => (
                              <SelectItem
                                key={`${plan.game}-${plan.days}`}
                                value={plan.days.toString()}
                                className="whitespace-normal leading-snug"
                              >
                                {plan.label} — {plan.credits} Cr (₹{plan.resellerCostInr} · MRP ₹{plan.marketPriceInr})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          Live {keyGame} pricing · {selectedKeyPlan ? `${selectedKeyPlan.discountPercent}% reseller discount` : "Select an active duration"}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={keyForm.control}
                    name="numberOfKeys"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Number of Keys</FormLabel>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-11 w-11"
                            onClick={() => field.onChange(Math.max(1, (field.value || 1) - 1))}
                            disabled={(field.value || 1) <= 1}
                          >
                            <FiMinus className="h-4 w-4" />
                          </Button>
                          <Input
                            type="number"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                Math.min(100, Math.max(1, parseInt(e.target.value, 10) || 1))
                              )
                            }
                            className="h-11 text-center"
                            min={1}
                            max={100}
                            data-testid="input-key-count"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-11 w-11"
                            onClick={() => field.onChange(Math.min(100, (field.value || 1) + 1))}
                            disabled={(field.value || 1) >= 100}
                          >
                            <FiPlus className="h-4 w-4" />
                          </Button>
                        </div>
                        <FormDescription className="text-xs">
                          Generate 1-100 keys at once (costs {keyCost?.totalCredits ?? 0} credit{(keyCost?.totalCredits ?? 0) !== 1 ? "s" : ""})
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={keyForm.control}
                    name="customKey"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Custom Key (Optional)</FormLabel>
                        <FormControl>
                          <Input
                            {...field}
                            placeholder="Enter custom key value"
                            className="h-11 font-mono"
                            data-testid="input-custom-key"
                          />
                        </FormControl>
                        <FormDescription className="text-xs">
                          Leave empty for auto-generated numeric keys. Only works for single key generation.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  {renderPricingSummary(keyCost, numberOfKeys || 1)}

                  <Button
                    type="submit"
                    className="w-full h-11"
                    disabled={
                      generateKeyMutation.isPending ||
                      !keyCost ||
                      credits < keyCost.totalCredits
                    }
                    data-testid="button-generate"
                  >
                    {generateKeyMutation.isPending ? (
                      <>
                        <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <FiKey className="mr-2 h-4 w-4" />
                        Generate {numberOfKeys} Key{(numberOfKeys || 1) > 1 ? "s" : ""} ({keyCost?.totalCredits ?? 0} Credit{(keyCost?.totalCredits ?? 0) !== 1 ? "s" : ""})
                      </>
                    )}
                  </Button>
                </form>
              </Form>
            </CardContent>
          </Card>
        ) : (
          <Card className="border-primary/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                <FiUser className="h-4 w-4 text-primary" />
                Credential Configuration
              </CardTitle>
              <CardDescription>Configure and generate username/password pairs</CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...credentialForm}>
                <form onSubmit={credentialForm.handleSubmit(onCredentialSubmit)} className="space-y-4">
                  <FormField
                    control={credentialForm.control}
                    name="product"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Product</FormLabel>
                        <Select
                          onValueChange={(val) => {
                            field.onChange(val);
                            credentialForm.setValue(
                              "game",
                              val === "ClerX Evo" ? "EVO_REBORN" : "FREE_FIRE",
                              { shouldValidate: true }
                            );
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-cred-product">
                              <SelectValue placeholder="Select product" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {PRODUCTS.map((product) => (
                              <SelectItem key={product} value={product}>
                                {product}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          ClerX Pro root → FREE FIRE · ClerX Evo → EVO REBORN
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={credentialForm.control}
                    name="game"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Game</FormLabel>
                        <Select
                          onValueChange={(val) => {
                            field.onChange(val);
                            credentialForm.setValue(
                              "product",
                              val === "EVO_REBORN" ? "ClerX Evo" : "ClerX Pro root",
                              { shouldValidate: true }
                            );
                          }}
                          value={field.value}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-cred-game">
                              <SelectValue placeholder="Select game" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="FREE_FIRE">FREE FIRE</SelectItem>
                            <SelectItem value="EVO_REBORN">EVO REBORN</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={credentialForm.control}
                    name="deviceLimit"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Device Limit</FormLabel>
                        <Select
                          onValueChange={(val) => field.onChange(parseInt(val, 10))}
                          value={field.value?.toString()}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-cred-device-limit">
                              <SelectValue placeholder="Select device limit" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="1">1 Device</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          Single device binding per credential
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={credentialForm.control}
                    name="expiryDays"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Expiry Duration</FormLabel>
                        <Select
                          onValueChange={(val) => field.onChange(parseInt(val, 10))}
                          value={field.value?.toString()}
                        >
                          <FormControl>
                            <SelectTrigger className="h-11" data-testid="select-cred-expiry">
                              <SelectValue placeholder="Select expiry" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent className="w-[var(--radix-select-trigger-width)]">
                            {credPlans.map((plan) => (
                              <SelectItem
                                key={`${plan.game}-${plan.days}`}
                                value={plan.days.toString()}
                                className="whitespace-normal leading-snug"
                              >
                                {plan.label} — {plan.credits} Cr (₹{plan.resellerCostInr} · MRP ₹{plan.marketPriceInr})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormDescription className="text-xs">
                          Live {credGame} pricing · {selectedCredPlan ? `${selectedCredPlan.discountPercent}% reseller discount` : "Select an active duration"}
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={credentialForm.control}
                    name="numberOfCredentials"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Number of Credentials</FormLabel>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-11 w-11"
                            onClick={() => field.onChange(Math.max(1, (field.value || 1) - 1))}
                            disabled={(field.value || 1) <= 1}
                          >
                            <FiMinus className="h-4 w-4" />
                          </Button>
                          <Input
                            type="number"
                            {...field}
                            onChange={(e) =>
                              field.onChange(
                                Math.min(100, Math.max(1, parseInt(e.target.value, 10) || 1))
                              )
                            }
                            className="h-11 text-center"
                            min={1}
                            max={100}
                            data-testid="input-cred-count"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-11 w-11"
                            onClick={() => field.onChange(Math.min(100, (field.value || 1) + 1))}
                            disabled={(field.value || 1) >= 100}
                          >
                            <FiPlus className="h-4 w-4" />
                          </Button>
                        </div>
                        <FormDescription className="text-xs">
                          Generate 1-100 credentials at once (costs {credCost?.totalCredits ?? 0} credit{(credCost?.totalCredits ?? 0) !== 1 ? "s" : ""})
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={credentialForm.control}
                      name="customUsername"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Custom Username (Optional)</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder="Custom username"
                              className="h-11 font-mono"
                              data-testid="input-custom-username"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={credentialForm.control}
                      name="customPassword"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Custom Password (Optional)</FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder="Custom password"
                              className="h-11 font-mono"
                              data-testid="input-custom-password"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Leave empty for auto-generated values. Only works for single credential generation.
                  </p>

                  {renderPricingSummary(credCost, numberOfCredentials || 1)}

                  <Button
                    type="submit"
                    className="w-full h-11"
                    disabled={
                      generateCredentialMutation.isPending ||
                      !credCost ||
                      credits < credCost.totalCredits
                    }
                    data-testid="button-generate-cred"
                  >
                    {generateCredentialMutation.isPending ? (
                      <>
                        <FiLoader className="mr-2 h-4 w-4 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <FiUser className="mr-2 h-4 w-4" />
                        Generate {numberOfCredentials} Credential
                        {(numberOfCredentials || 1) > 1 ? "s" : ""} ({credCost?.totalCredits ?? 0} Credit{(credCost?.totalCredits ?? 0) !== 1 ? "s" : ""})
                      </>
                    )}
                  </Button>
                </form>
              </Form>
            </CardContent>
          </Card>
        )}

        {generatedKeys.length > 0 && (
          <Card className="border-green-500/20">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-base">Generated Keys</CardTitle>
                {generatedKeys.length > 1 && (
                  <Button size="sm" variant="outline" onClick={copyAllKeys}>
                    <FiCopy className="h-3 w-3 mr-1" />
                    Copy All
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {generatedKeys.map((key, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between p-3 bg-muted/50 rounded-lg gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <code className="text-sm font-mono text-primary truncate block">
                      {key.keyValue}
                    </code>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <Badge variant="outline" className="text-xs gap-1">
                        <FiPackage className="h-3 w-3" />
                        {key.product || DEFAULT_PRODUCT}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {key.game}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        {key.expiryDays}d
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        {key.deviceLimit} dev
                      </Badge>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => copyItem(key.keyValue)}>
                    {copiedItem === key.keyValue ? (
                      <FiCheck className="h-4 w-4 text-green-500" />
                    ) : (
                      <FiCopy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {generatedCredentials.length > 0 && (
          <Card className="border-green-500/20">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-base">Generated Credentials</CardTitle>
                {generatedCredentials.length > 1 && (
                  <Button size="sm" variant="outline" onClick={copyAllCredentials}>
                    <FiCopy className="h-3 w-3 mr-1" />
                    Copy All
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {generatedCredentials.map((cred, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between p-3 bg-muted/50 rounded-lg gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">User:</span>
                        <code className="text-sm font-mono text-primary truncate">
                          {cred.username}
                        </code>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs text-muted-foreground">Pass:</span>
                        <code className="text-sm font-mono text-primary truncate">
                          {cred.password}
                        </code>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <Badge variant="outline" className="text-xs gap-1">
                        <FiPackage className="h-3 w-3" />
                        {cred.product || DEFAULT_PRODUCT}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {cred.game}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        {cred.expiryDays}d
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        {cred.deviceLimit} dev
                      </Badge>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => copyItem(`${cred.username}:${cred.password}`)}
                  >
                    {copiedItem === `${cred.username}:${cred.password}` ? (
                      <FiCheck className="h-4 w-4 text-green-500" />
                    ) : (
                      <FiCopy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </main>

      <ResellerNav />
    </div>
  );
}

export default function ResellerGeneratePage() {
  return (
    <ResellerRoute>
      <ResellerGenerateContent />
    </ResellerRoute>
  );
}
