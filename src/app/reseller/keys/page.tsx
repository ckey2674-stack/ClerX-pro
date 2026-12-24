"use client";

import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  FiSearch,
  FiCopy,
  FiCheck,
  FiTrash2,
  FiLoader,
  FiFilter,
  FiSmartphone,
  FiKey,
  FiRefreshCw,
  FiInfo,
  FiUser,
  FiClock,
} from "react-icons/fi";
import { ResellerNav } from "@/components/reseller-nav";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useResellerWebSocket } from "@/hooks/use-reseller-websocket";
import type { Key, UserCredential } from "@shared/schema";
import { ResellerRoute } from "@/components/route-guards";

type ViewType = "keys" | "credentials";

const RESET_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function getResetCooldownInfo(lastResetAt: string | Date | null | undefined): {
  inCooldown: boolean;
  remainingLabel: string;
} {
  if (!lastResetAt) return { inCooldown: false, remainingLabel: "" };
  const elapsed = Date.now() - new Date(lastResetAt).getTime();
  if (elapsed >= RESET_COOLDOWN_MS) return { inCooldown: false, remainingLabel: "" };
  const remainingMs = RESET_COOLDOWN_MS - elapsed;
  const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const remainingLabel =
    hours > 0 && minutes > 0 ? `${hours}h ${minutes}m` : hours > 0 ? `${hours}h` : `${minutes}m`;
  return { inCooldown: true, remainingLabel };
}

function ResellerKeysContent() {
  const { toast } = useToast();
  const [viewType, setViewType] = useState<ViewType>("keys");
  const [search, setSearch] = useState("");
  const [gameFilter, setGameFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

  const [deleteKeyDialog, setDeleteKeyDialog] = useState<{
    open: boolean;
    keyId: string;
    keyValue: string;
  } | null>(null);
  const [resetKeyDialog, setResetKeyDialog] = useState<{
    open: boolean;
    keyId: string;
    keyValue: string;
    deviceCount: number;
  } | null>(null);
  const [resetAllKeysDialog, setResetAllKeysDialog] = useState(false);
  const [keyDetailsDialog, setKeyDetailsDialog] = useState<{ open: boolean; key: Key } | null>(null);

  const [deleteCredDialog, setDeleteCredDialog] = useState<{
    open: boolean;
    credId: string;
    username: string;
  } | null>(null);
  const [resetCredDialog, setResetCredDialog] = useState<{
    open: boolean;
    credId: string;
    username: string;
    deviceCount: number;
  } | null>(null);
  const [resetAllCredsDialog, setResetAllCredsDialog] = useState(false);
  const [credDetailsDialog, setCredDetailsDialog] = useState<{
    open: boolean;
    credential: UserCredential;
  } | null>(null);

  useResellerWebSocket();

  const { data: keys, isLoading: keysLoading } = useQuery<Key[]>({
    queryKey: ["/api/reseller/keys"],
  });

  const { data: credentials, isLoading: credentialsLoading } = useQuery<UserCredential[]>({
    queryKey: ["/api/reseller/credentials"],
  });

  const deleteKeyMutation = useMutation({
    mutationFn: async (keyId: string) => {
      return apiRequest("DELETE", `/api/reseller/keys/${keyId}`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/keys"] });
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/stats"] });
      toast({ title: "Key Deleted", description: "Key has been removed successfully" });
      setDeleteKeyDialog(null);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const resetKeyMutation = useMutation({
    mutationFn: async (keyId: string) => {
      return apiRequest<{ success: boolean; devicesRemoved: number }>(
        "POST",
        `/api/reseller/keys/${keyId}/reset`,
        {}
      );
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/keys"] });
      const deviceCount = data?.devicesRemoved ?? 0;
      toast({
        title: "Key Reset",
        description: `Device bindings removed (${deviceCount} device(s) cleared). Next reset available in 24h.`,
      });
      setResetKeyDialog(null);
    },
    onError: (error: Error) => {
      toast({ title: "Reset Blocked", description: error.message, variant: "destructive" });
    },
  });

  const resetAllKeysMutation = useMutation({
    mutationFn: async () => {
      return apiRequest<{
        success: boolean;
        keysReset: number;
        devicesRemoved: number;
        skippedCooldown?: number;
      }>("POST", `/api/reseller/keys/reset-all`, {});
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/keys"] });
      const keysCount = data?.keysReset ?? 0;
      const deviceCount = data?.devicesRemoved ?? 0;
      const skipped = data?.skippedCooldown ?? 0;
      toast({
        title: "Keys Reset",
        description: `${keysCount} key(s) reset (${deviceCount} device(s) cleared)${skipped > 0 ? `. ${skipped} skipped (24h cooldown).` : "."}`,
      });
      setResetAllKeysDialog(false);
    },
    onError: (error: Error) => {
      toast({ title: "Reset Blocked", description: error.message, variant: "destructive" });
    },
  });

  const deleteCredMutation = useMutation({
    mutationFn: async (credId: string) => {
      return apiRequest("DELETE", `/api/reseller/credentials/${credId}`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/credentials"] });
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/stats"] });
      toast({ title: "Credential Deleted", description: "Credential has been removed successfully" });
      setDeleteCredDialog(null);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const resetCredMutation = useMutation({
    mutationFn: async (credId: string) => {
      return apiRequest<{ success: boolean; devicesRemoved: number }>(
        "POST",
        `/api/reseller/credentials/${credId}/reset`,
        {}
      );
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/credentials"] });
      const deviceCount = data?.devicesRemoved ?? 0;
      toast({
        title: "Credential Reset",
        description: `Device bindings removed (${deviceCount} device(s) cleared). Next reset available in 24h.`,
      });
      setResetCredDialog(null);
    },
    onError: (error: Error) => {
      toast({ title: "Reset Blocked", description: error.message, variant: "destructive" });
    },
  });

  const resetAllCredsMutation = useMutation({
    mutationFn: async () => {
      return apiRequest<{
        success: boolean;
        credentialsReset: number;
        devicesRemoved: number;
        skippedCooldown?: number;
      }>("POST", `/api/reseller/credentials/reset-all`, {});
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/credentials"] });
      const credsCount = data?.credentialsReset ?? 0;
      const deviceCount = data?.devicesRemoved ?? 0;
      const skipped = data?.skippedCooldown ?? 0;
      toast({
        title: "Credentials Reset",
        description: `${credsCount} credential(s) reset (${deviceCount} device(s) cleared)${skipped > 0 ? `. ${skipped} skipped (24h cooldown).` : "."}`,
      });
      setResetAllCredsDialog(false);
    },
    onError: (error: Error) => {
      toast({ title: "Reset Blocked", description: error.message, variant: "destructive" });
    },
  });

  const copyItem = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedItem(text);
    setTimeout(() => setCopiedItem(null), 2000);
    toast({ title: "Copied", description: "Copied to clipboard" });
  };

  const isExpired = (item: Key | UserCredential) => {
    if (!item.expiresAt) return false;
    return new Date(item.expiresAt) < new Date();
  };

  const getStatus = (item: Key | UserCredential) => {
    if (item.isPaused) return "paused";
    if (!item.isActive) return "inactive";
    if (isExpired(item)) return "expired";
    if (!item.activatedAt) return "unused";
    return "active";
  };

  const filteredKeys = keys?.filter((key) => {
    const matchesSearch = key.keyValue.toLowerCase().includes(search.toLowerCase());
    const matchesGame = gameFilter === "all" || key.game === gameFilter;
    const status = getStatus(key);
    const matchesStatus = statusFilter === "all" || status === statusFilter;
    return matchesSearch && matchesGame && matchesStatus;
  });

  const filteredCredentials = credentials?.filter((cred) => {
    const matchesSearch =
      cred.username.toLowerCase().includes(search.toLowerCase()) ||
      cred.password.toLowerCase().includes(search.toLowerCase());
    const matchesGame = gameFilter === "all" || cred.game === gameFilter;
    const status = getStatus(cred);
    const matchesStatus = statusFilter === "all" || status === statusFilter;
    return matchesSearch && matchesGame && matchesStatus;
  });

  const resettableKeys =
    keys?.filter(
      (k) =>
        k.deviceIds &&
        k.deviceIds.length > 0 &&
        !getResetCooldownInfo(k.lastResetAt).inCooldown
    ) || [];

  const resettableCreds =
    credentials?.filter(
      (c) =>
        c.deviceIds &&
        c.deviceIds.length > 0 &&
        !getResetCooldownInfo(c.lastResetAt).inCooldown
    ) || [];

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return "Not activated";
    return new Date(date).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };

  const formatDateTime = (date: string | Date | null | undefined) => {
    if (!date) return "N/A";
    return new Date(date).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const isLoading = viewType === "keys" ? keysLoading : credentialsLoading;
  const currentList = viewType === "keys" ? filteredKeys : filteredCredentials;
  const totalCount = viewType === "keys" ? keys?.length : credentials?.length;

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 z-40 bg-gradient-to-r from-primary/10 via-primary/5 to-background border-b border-primary/20 backdrop-blur-sm">
        <div className="px-4 py-3 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 shadow-lg shadow-blue-500/25">
                {viewType === "keys" ? (
                  <FiKey className="h-5 w-5 text-white" />
                ) : (
                  <FiUser className="h-5 w-5 text-white" />
                )}
              </div>
              <div>
                <h1 className="text-lg font-bold text-foreground">
                  Manage {viewType === "keys" ? "Keys" : "Credentials"}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {currentList?.length || 0} of {totalCount || 0} items • Reset 1x/24h
                </p>
              </div>
            </div>
            <div className="flex gap-1">
              {viewType === "keys" ? (
                resettableKeys.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1 text-orange-600 border-orange-600/30"
                    onClick={() => setResetAllKeysDialog(true)}
                    data-testid="button-reset-all-keys"
                  >
                    <FiRefreshCw className="h-3 w-3" />
                    <span className="hidden sm:inline">Reset Eligible</span>
                  </Button>
                )
              ) : (
                resettableCreds.length > 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1 text-orange-600 border-orange-600/30"
                    onClick={() => setResetAllCredsDialog(true)}
                    data-testid="button-reset-all-creds"
                  >
                    <FiRefreshCw className="h-3 w-3" />
                    <span className="hidden sm:inline">Reset Eligible</span>
                  </Button>
                )
              )}
            </div>
          </div>

          <div className="flex gap-2 p-1 bg-muted/50 rounded-lg">
            <Button
              variant={viewType === "keys" ? "default" : "ghost"}
              className="flex-1 h-9"
              onClick={() => setViewType("keys")}
              data-testid="toggle-view-keys"
            >
              <FiKey className="h-4 w-4 mr-2" />
              Keys
            </Button>
            <Button
              variant={viewType === "credentials" ? "default" : "ghost"}
              className="flex-1 h-9"
              onClick={() => setViewType("credentials")}
              data-testid="toggle-view-credentials"
            >
              <FiUser className="h-4 w-4 mr-2" />
              User-Pass
            </Button>
          </div>

          <div className="relative">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={viewType === "keys" ? "Search keys..." : "Search credentials..."}
              className="pl-10 h-10 bg-muted/50"
              data-testid="input-search"
            />
          </div>

          <div className="flex gap-2">
            <Select value={gameFilter} onValueChange={setGameFilter}>
              <SelectTrigger className="h-9 flex-1" data-testid="filter-game">
                <FiFilter className="h-3 w-3 mr-1" />
                <SelectValue placeholder="Game" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Games</SelectItem>
                <SelectItem value="FREE_FIRE">FREE FIRE</SelectItem>
                <SelectItem value="EVO_REBORN">EVO REBORN</SelectItem>
              </SelectContent>
            </Select>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 flex-1" data-testid="filter-status">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="unused">Unused</SelectItem>
                <SelectItem value="paused">Paused</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </header>

      <main className="p-4 space-y-3">
        {isLoading ? (
          [...Array(5)].map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <Skeleton className="h-6 w-48 mb-2" />
                <Skeleton className="h-4 w-32" />
              </CardContent>
            </Card>
          ))
        ) : currentList?.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <p className="text-muted-foreground">
                No {viewType === "keys" ? "keys" : "credentials"} found
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {search || gameFilter !== "all" || statusFilter !== "all"
                  ? "Try adjusting your filters"
                  : `Generate your first ${viewType === "keys" ? "key" : "credential"} to get started`}
              </p>
            </CardContent>
          </Card>
        ) : viewType === "keys" ? (
          filteredKeys?.map((key) => {
            const status = getStatus(key);
            const hasDevices = key.deviceIds && key.deviceIds.length > 0;
            const isPaused = key.isPaused;
            const cooldown = getResetCooldownInfo(key.lastResetAt);
            const canReset = hasDevices && !cooldown.inCooldown;

            return (
              <Card
                key={key._id}
                className={`${status === "expired" ? "opacity-60" : ""} ${isPaused ? "border-yellow-500/50" : ""}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <code
                        className={`text-sm font-mono truncate block ${isPaused ? "text-yellow-600" : "text-primary"}`}
                      >
                        {key.keyValue}
                      </code>
                      <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                        <Badge variant="outline" className="text-xs">
                          {key.product || "ClerX Pro root"}
                        </Badge>
                        <Badge variant="outline" className="text-xs">
                          {key.game}
                        </Badge>
                        <Badge
                          variant={
                            status === "active"
                              ? "default"
                              : status === "unused"
                                ? "secondary"
                                : status === "paused"
                                  ? "outline"
                                  : "destructive"
                          }
                          className={`text-xs ${status === "paused" ? "bg-yellow-500/20 text-yellow-600 border-yellow-500/30" : ""}`}
                        >
                          {status.charAt(0).toUpperCase() + status.slice(1)}
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                          {key.expiryDays}d
                        </Badge>
                      </div>
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <FiSmartphone className="h-3 w-3" />
                          <span>
                            Devices: {key.deviceIds?.length || 0} / {key.deviceLimit}
                          </span>
                        </div>
                        {key.expiresAt && (
                          <p className="text-xs text-muted-foreground">
                            Expires: {formatDate(key.expiresAt)}
                          </p>
                        )}
                        {!key.activatedAt && (
                          <p className="text-xs text-muted-foreground">Not yet activated</p>
                        )}
                        {cooldown.inCooldown && (
                          <p className="text-xs text-orange-400 flex items-center gap-1">
                            <FiClock className="h-3 w-3" />
                            Reset cooldown: {cooldown.remainingLabel}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setKeyDetailsDialog({ open: true, key })}
                        title="View Details"
                      >
                        <FiInfo className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => copyItem(key.keyValue)}
                        title="Copy Key"
                      >
                        {copiedItem === key.keyValue ? (
                          <FiCheck className="h-4 w-4 text-green-500" />
                        ) : (
                          <FiCopy className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={`h-8 w-8 ${canReset ? "text-orange-500 hover:text-orange-600" : "text-muted-foreground"}`}
                        onClick={() =>
                          setResetKeyDialog({
                            open: true,
                            keyId: key._id,
                            keyValue: key.keyValue,
                            deviceCount: key.deviceIds?.length || 0,
                          })
                        }
                        disabled={!canReset}
                        title={
                          cooldown.inCooldown
                            ? `Reset available in ${cooldown.remainingLabel}`
                            : hasDevices
                              ? "Reset HWID (1x / 24h)"
                              : "No bound device"
                        }
                        data-testid={`button-reset-key-${key._id}`}
                      >
                        <FiRefreshCw className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        onClick={() =>
                          setDeleteKeyDialog({
                            open: true,
                            keyId: key._id,
                            keyValue: key.keyValue,
                          })
                        }
                        title="Delete"
                      >
                        <FiTrash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        ) : (
          filteredCredentials?.map((cred) => {
            const status = getStatus(cred);
            const hasDevices = cred.deviceIds && cred.deviceIds.length > 0;
            const isPaused = cred.isPaused;
            const cooldown = getResetCooldownInfo(cred.lastResetAt);
            const canReset = hasDevices && !cooldown.inCooldown;

            return (
              <Card
                key={cred._id}
                className={`${status === "expired" ? "opacity-60" : ""} ${isPaused ? "border-yellow-500/50" : ""}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 min-w-0">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs text-muted-foreground shrink-0">User:</span>
                          <code
                            className={`text-sm font-mono truncate ${isPaused ? "text-yellow-600" : "text-primary"}`}
                          >
                            {cred.username}
                          </code>
                        </div>
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-xs text-muted-foreground shrink-0">Pass:</span>
                          <code
                            className={`text-sm font-mono truncate ${isPaused ? "text-yellow-600" : "text-primary"}`}
                          >
                            {cred.password}
                          </code>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                        <Badge variant="outline" className="text-xs">
                          {cred.product || "ClerX Pro root"}
                        </Badge>
                        <Badge variant="outline" className="text-xs">
                          {cred.game}
                        </Badge>
                        <Badge
                          variant={
                            status === "active"
                              ? "default"
                              : status === "unused"
                                ? "secondary"
                                : status === "paused"
                                  ? "outline"
                                  : "destructive"
                          }
                          className={`text-xs ${status === "paused" ? "bg-yellow-500/20 text-yellow-600 border-yellow-500/30" : ""}`}
                        >
                          {status.charAt(0).toUpperCase() + status.slice(1)}
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                          {cred.expiryDays}d
                        </Badge>
                      </div>
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center gap-1 text-xs text-muted-foreground">
                          <FiSmartphone className="h-3 w-3" />
                          <span>
                            Devices: {cred.deviceIds?.length || 0} / {cred.deviceLimit}
                          </span>
                        </div>
                        {cred.expiresAt && (
                          <p className="text-xs text-muted-foreground">
                            Expires: {formatDate(cred.expiresAt)}
                          </p>
                        )}
                        {!cred.activatedAt && (
                          <p className="text-xs text-muted-foreground">Not yet activated</p>
                        )}
                        {cooldown.inCooldown && (
                          <p className="text-xs text-orange-400 flex items-center gap-1">
                            <FiClock className="h-3 w-3" />
                            Reset cooldown: {cooldown.remainingLabel}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => setCredDetailsDialog({ open: true, credential: cred })}
                        title="View Details"
                      >
                        <FiInfo className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => copyItem(`${cred.username}:${cred.password}`)}
                        title="Copy"
                      >
                        {copiedItem === `${cred.username}:${cred.password}` ? (
                          <FiCheck className="h-4 w-4 text-green-500" />
                        ) : (
                          <FiCopy className="h-4 w-4" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className={`h-8 w-8 ${canReset ? "text-orange-500 hover:text-orange-600" : "text-muted-foreground"}`}
                        onClick={() =>
                          setResetCredDialog({
                            open: true,
                            credId: cred._id,
                            username: cred.username,
                            deviceCount: cred.deviceIds?.length || 0,
                          })
                        }
                        disabled={!canReset}
                        title={
                          cooldown.inCooldown
                            ? `Reset available in ${cooldown.remainingLabel}`
                            : hasDevices
                              ? "Reset HWID (1x / 24h)"
                              : "No bound device"
                        }
                        data-testid={`button-reset-cred-${cred._id}`}
                      >
                        <FiRefreshCw className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        onClick={() =>
                          setDeleteCredDialog({
                            open: true,
                            credId: cred._id,
                            username: cred.username,
                          })
                        }
                        title="Delete"
                      >
                        <FiTrash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </main>

      {/* Key Dialogs */}
      <Dialog open={deleteKeyDialog?.open} onOpenChange={(open) => !open && setDeleteKeyDialog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle>Delete Key</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this key? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 min-w-0">
            <code className="text-sm font-mono p-2.5 bg-muted rounded-lg block text-center break-all">
              {deleteKeyDialog?.keyValue}
            </code>
          </div>
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setDeleteKeyDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => deleteKeyDialog && deleteKeyMutation.mutate(deleteKeyDialog.keyId)}
              disabled={deleteKeyMutation.isPending}
            >
              {deleteKeyMutation.isPending ? <FiLoader className="h-4 w-4 animate-spin" /> : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetKeyDialog?.open} onOpenChange={(open) => !open && setResetKeyDialog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle>Reset Key HWID</DialogTitle>
            <DialogDescription>
              This removes {resetKeyDialog?.deviceCount || 0} device binding(s). You can reset this key once every 24 hours.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 min-w-0">
            <code className="text-sm font-mono p-2.5 bg-muted rounded-lg block text-center break-all">
              {resetKeyDialog?.keyValue}
            </code>
          </div>
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setResetKeyDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="default"
              className="flex-1"
              onClick={() => resetKeyDialog && resetKeyMutation.mutate(resetKeyDialog.keyId)}
              disabled={resetKeyMutation.isPending}
            >
              {resetKeyMutation.isPending ? <FiLoader className="h-4 w-4 animate-spin" /> : "Reset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetAllKeysDialog} onOpenChange={setResetAllKeysDialog}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle>Reset Eligible Keys</DialogTitle>
            <DialogDescription>
              This removes device bindings from all your keys not reset in the last 24 hours ({resettableKeys.length} eligible).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setResetAllKeysDialog(false)}>
              Cancel
            </Button>
            <Button
              variant="default"
              className="flex-1"
              onClick={() => resetAllKeysMutation.mutate()}
              disabled={resetAllKeysMutation.isPending}
            >
              {resetAllKeysMutation.isPending ? (
                <FiLoader className="h-4 w-4 animate-spin" />
              ) : (
                "Reset Eligible"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={keyDetailsDialog?.open} onOpenChange={(open) => !open && setKeyDetailsDialog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md max-h-[85vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle className="text-base sm:text-lg">Key Details</DialogTitle>
          </DialogHeader>
          {keyDetailsDialog?.key && (
            <div className="space-y-3.5 min-w-0">
              <div className="rounded-lg bg-muted/40 border border-border/60 p-3 min-w-0">
                <p className="text-[11px] text-muted-foreground mb-1">Key Value</p>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <code className="text-sm font-mono text-primary break-all min-w-0">
                    {keyDetailsDialog.key.keyValue}
                  </code>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={() => copyItem(keyDetailsDialog.key.keyValue)}
                    title="Copy Key"
                  >
                    {copiedItem === keyDetailsDialog.key.keyValue ? (
                      <FiCheck className="h-3.5 w-3.5 text-green-500" />
                    ) : (
                      <FiCopy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-x-3 gap-y-3 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Product</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {keyDetailsDialog.key.product || "ClerX Pro root"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Game</p>
                  <p className="text-xs sm:text-sm font-medium break-all">
                    {keyDetailsDialog.key.game}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Expiry Days</p>
                  <p className="text-xs sm:text-sm font-medium">
                    {keyDetailsDialog.key.expiryDays}d
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Device Limit</p>
                  <p className="text-xs sm:text-sm font-medium">
                    {keyDetailsDialog.key.deviceLimit}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Devices Used</p>
                  <p className="text-xs sm:text-sm font-medium">
                    {keyDetailsDialog.key.deviceIds?.length || 0} / {keyDetailsDialog.key.deviceLimit}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Status</p>
                  <Badge
                    variant={
                      getStatus(keyDetailsDialog.key) === "active"
                        ? "default"
                        : getStatus(keyDetailsDialog.key) === "unused"
                          ? "secondary"
                          : getStatus(keyDetailsDialog.key) === "paused"
                            ? "outline"
                            : "destructive"
                    }
                    className={`mt-0.5 text-[11px] ${
                      getStatus(keyDetailsDialog.key) === "paused"
                        ? "bg-yellow-500/20 text-yellow-600 border-yellow-500/30"
                        : ""
                    }`}
                  >
                    {getStatus(keyDetailsDialog.key).charAt(0).toUpperCase() +
                      getStatus(keyDetailsDialog.key).slice(1)}
                  </Badge>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Created</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(keyDetailsDialog.key.createdAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Activated</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(keyDetailsDialog.key.activatedAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Expires</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(keyDetailsDialog.key.expiresAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Last Reset</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(keyDetailsDialog.key.lastResetAt)}
                  </p>
                </div>
              </div>
              {keyDetailsDialog.key.deviceIds && keyDetailsDialog.key.deviceIds.length > 0 && (
                <>
                  <Separator />
                  <div className="min-w-0">
                    <p className="text-[11px] text-muted-foreground mb-1.5">Registered Devices</p>
                    <div className="space-y-1.5 min-w-0">
                      {keyDetailsDialog.key.deviceIds.map((deviceId, idx) => (
                        <div
                          key={idx}
                          className="flex items-start justify-between gap-2 p-2 bg-muted/60 rounded-lg border border-border/50 min-w-0"
                        >
                          <code className="text-[11px] font-mono break-all whitespace-normal leading-relaxed text-foreground/90 min-w-0 flex-1">
                            {deviceId}
                          </code>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 shrink-0"
                            onClick={() => copyItem(deviceId)}
                            title="Copy Device ID"
                          >
                            {copiedItem === deviceId ? (
                              <FiCheck className="h-3 w-3 text-green-500" />
                            ) : (
                              <FiCopy className="h-3 w-3" />
                            )}
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Credential Dialogs */}
      <Dialog open={deleteCredDialog?.open} onOpenChange={(open) => !open && setDeleteCredDialog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle>Delete Credential</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this credential? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 min-w-0">
            <code className="text-sm font-mono p-2.5 bg-muted rounded-lg block text-center break-all">
              {deleteCredDialog?.username}
            </code>
          </div>
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setDeleteCredDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="flex-1"
              onClick={() => deleteCredDialog && deleteCredMutation.mutate(deleteCredDialog.credId)}
              disabled={deleteCredMutation.isPending}
            >
              {deleteCredMutation.isPending ? (
                <FiLoader className="h-4 w-4 animate-spin" />
              ) : (
                "Delete"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetCredDialog?.open} onOpenChange={(open) => !open && setResetCredDialog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle>Reset Credential HWID</DialogTitle>
            <DialogDescription>
              This removes {resetCredDialog?.deviceCount || 0} device binding(s). You can reset this credential once every 24 hours.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2 min-w-0">
            <code className="text-sm font-mono p-2.5 bg-muted rounded-lg block text-center break-all">
              {resetCredDialog?.username}
            </code>
          </div>
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setResetCredDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="default"
              className="flex-1"
              onClick={() => resetCredDialog && resetCredMutation.mutate(resetCredDialog.credId)}
              disabled={resetCredMutation.isPending}
            >
              {resetCredMutation.isPending ? <FiLoader className="h-4 w-4 animate-spin" /> : "Reset"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetAllCredsDialog} onOpenChange={setResetAllCredsDialog}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle>Reset Eligible Credentials</DialogTitle>
            <DialogDescription>
              This removes device bindings from all your credentials not reset in the last 24 hours ({resettableCreds.length} eligible).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-row gap-2">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setResetAllCredsDialog(false)}
            >
              Cancel
            </Button>
            <Button
              variant="default"
              className="flex-1"
              onClick={() => resetAllCredsMutation.mutate()}
              disabled={resetAllCredsMutation.isPending}
            >
              {resetAllCredsMutation.isPending ? (
                <FiLoader className="h-4 w-4 animate-spin" />
              ) : (
                "Reset Eligible"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={credDetailsDialog?.open} onOpenChange={(open) => !open && setCredDetailsDialog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md max-h-[85vh] overflow-y-auto overflow-x-hidden p-4 sm:p-6 rounded-xl">
          <DialogHeader className="text-left pr-8">
            <DialogTitle className="text-base sm:text-lg">Credential Details</DialogTitle>
          </DialogHeader>
          {credDetailsDialog?.credential && (
            <div className="space-y-3.5 min-w-0">
              <div className="rounded-lg bg-muted/40 border border-border/60 p-3 space-y-2 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground">Username</p>
                      <code className="text-sm font-mono text-primary break-all">
                        {credDetailsDialog.credential.username}
                      </code>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground">Password</p>
                      <code className="text-sm font-mono text-primary break-all">
                        {credDetailsDialog.credential.password}
                      </code>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={() =>
                      copyItem(
                        `${credDetailsDialog.credential.username}:${credDetailsDialog.credential.password}`
                      )
                    }
                    title="Copy Credentials"
                  >
                    {copiedItem ===
                    `${credDetailsDialog.credential.username}:${credDetailsDialog.credential.password}` ? (
                      <FiCheck className="h-3.5 w-3.5 text-green-500" />
                    ) : (
                      <FiCopy className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-x-3 gap-y-3 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Product</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {credDetailsDialog.credential.product || "ClerX Pro root"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Game</p>
                  <p className="text-xs sm:text-sm font-medium break-all">
                    {credDetailsDialog.credential.game}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Expiry Days</p>
                  <p className="text-xs sm:text-sm font-medium">
                    {credDetailsDialog.credential.expiryDays}d
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Device Limit</p>
                  <p className="text-xs sm:text-sm font-medium">
                    {credDetailsDialog.credential.deviceLimit}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Devices Used</p>
                  <p className="text-xs sm:text-sm font-medium">
                    {credDetailsDialog.credential.deviceIds?.length || 0} /{" "}
                    {credDetailsDialog.credential.deviceLimit}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Status</p>
                  <Badge
                    variant={
                      getStatus(credDetailsDialog.credential) === "active"
                        ? "default"
                        : getStatus(credDetailsDialog.credential) === "unused"
                          ? "secondary"
                          : getStatus(credDetailsDialog.credential) === "paused"
                            ? "outline"
                            : "destructive"
                    }
                    className={`mt-0.5 text-[11px] ${
                      getStatus(credDetailsDialog.credential) === "paused"
                        ? "bg-yellow-500/20 text-yellow-600 border-yellow-500/30"
                        : ""
                    }`}
                  >
                    {getStatus(credDetailsDialog.credential).charAt(0).toUpperCase() +
                      getStatus(credDetailsDialog.credential).slice(1)}
                  </Badge>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Created</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(credDetailsDialog.credential.createdAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Activated</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(credDetailsDialog.credential.activatedAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Expires</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(credDetailsDialog.credential.expiresAt)}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] text-muted-foreground">Last Reset</p>
                  <p className="text-xs sm:text-sm font-medium break-words">
                    {formatDateTime(credDetailsDialog.credential.lastResetAt)}
                  </p>
                </div>
              </div>
              {credDetailsDialog.credential.deviceIds &&
                credDetailsDialog.credential.deviceIds.length > 0 && (
                  <>
                    <Separator />
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground mb-1.5">Registered Devices</p>
                      <div className="space-y-1.5 min-w-0">
                        {credDetailsDialog.credential.deviceIds.map((deviceId, idx) => (
                          <div
                            key={idx}
                            className="flex items-start justify-between gap-2 p-2 bg-muted/60 rounded-lg border border-border/50 min-w-0"
                          >
                            <code className="text-[11px] font-mono break-all whitespace-normal leading-relaxed text-foreground/90 min-w-0 flex-1">
                              {deviceId}
                            </code>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 shrink-0"
                              onClick={() => copyItem(deviceId)}
                              title="Copy Device ID"
                            >
                              {copiedItem === deviceId ? (
                                <FiCheck className="h-3 w-3 text-green-500" />
                              ) : (
                                <FiCopy className="h-3 w-3" />
                              )}
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ResellerNav />
    </div>
  );
}

export default function ResellerKeysPage() {
  return (
    <ResellerRoute>
      <ResellerKeysContent />
    </ResellerRoute>
  );
}
