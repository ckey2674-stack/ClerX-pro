"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  FiUser,
  FiCalendar,
  FiDollarSign,
  FiTag,
  FiEdit2,
  FiKey,
  FiLock,
  FiAlertCircle,
  FiCheck,
  FiEye,
  FiEyeOff,
  FiCode,
  FiCopy,
  FiPlus,
  FiTrash2,
  FiChevronDown,
  FiChevronUp,
  FiLoader,
  FiShield,
} from "react-icons/fi";
import { ResellerNav } from "@/components/reseller-nav";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { useResellerAuth } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { useResellerWebSocket } from "@/hooks/use-reseller-websocket";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ResellerRoute } from "@/components/route-guards";

interface ProfileData {
  id: string;
  username: string;
  credits: number;
  referralTokenUsed: string;
  createdAt: string;
  isActive: boolean;
  isBanned: boolean;
}

interface ResellerApiKeyItem {
  _id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  createdAt: string;
}

interface ApiDocEndpoint {
  method: "GET" | "POST" | "DELETE";
  path: string;
  description: string;
  request?: string;
  response: string;
}

const resellerApiEndpoints: ApiDocEndpoint[] = [
  {
    method: "GET",
    path: "/api/reseller/profile",
    description: "Fetch your reseller account profile and current credit balance.",
    response: `{
  "success": true,
  "profile": {
    "id": "...",
    "username": "reseller1",
    "credits": 100,
    "isActive": true,
    "isBanned": false
  }
}`,
  },
  {
    method: "GET",
    path: "/api/reseller/credits",
    description: "Get your remaining credit balance.",
    response: `{
  "credits": 100
}`,
  },
  {
    method: "GET",
    path: "/api/reseller/keys",
    description: "List all license keys owned by your reseller account.",
    response: `[
  {
    "_id": "676...",
    "keyValue": "5829104736",
    "product": "ClerX Pro root",
    "game": "FREE_FIRE",
    "deviceLimit": 1,
    "expiryDays": 3,
    "deviceIds": [],
    "isActive": true,
    "isPaused": false,
    "lastResetAt": null
  }
]`,
  },
  {
    method: "POST",
    path: "/api/reseller/keys/generate",
    description:
      "Generate numeric keys (min 10 digits) for ClerX Pro root (FREE_FIRE) or ClerX Evo (EVO_REBORN). Expiry must be 1, 3, 7, or 30 days (costs 1, 3, 7, or 30 credits per key).",
    request: `{
  "product": "ClerX Pro root",
  "game": "FREE_FIRE",
  "deviceLimit": 1,
  "expiryDays": 1,
  "numberOfKeys": 1,
  "customKey": ""
}`,
    response: `{
  "success": true,
  "keys": [
    {
      "keyValue": "8492017463",
      "product": "ClerX Pro root",
      "game": "FREE_FIRE",
      "deviceLimit": 1,
      "expiryDays": 1
    }
  ],
  "creditsUsed": 1,
  "remainingCredits": 99
}`,
  },
  {
    method: "POST",
    path: "/api/reseller/keys/reset",
    description:
      "Reset HWID/device binding for a key by key string or keyId. Limited to 1 reset per 24 hours per key.",
    request: `{
  "key": "8492017463"
}`,
    response: `{
  "success": true,
  "message": "Key has been reset successfully. Device bindings removed.",
  "devicesRemoved": 1,
  "nextResetAt": "2026-12-18T04:38:00.000Z"
}`,
  },
  {
    method: "POST",
    path: "/api/reseller/keys/:id/reset",
    description: "Reset HWID/device binding by key _id (1 reset per 24 hours per key).",
    response: `{
  "success": true,
  "message": "Key has been reset successfully. Device bindings removed.",
  "devicesRemoved": 1,
  "nextResetAt": "2026-12-18T04:38:00.000Z"
}`,
  },
  {
    method: "DELETE",
    path: "/api/reseller/keys/:id",
    description: "Permanently delete a license key by _id.",
    response: `{
  "success": true
}`,
  },
  {
    method: "GET",
    path: "/api/reseller/credentials",
    description: "List all user-pass credentials owned by your reseller account.",
    response: `[
  {
    "_id": "676...",
    "username": "swiftwolf1234",
    "password": "********",
    "product": "ClerX Pro root",
    "game": "FREE_FIRE",
    "deviceLimit": 1,
    "expiryDays": 7
  }
]`,
  },
  {
    method: "POST",
    path: "/api/reseller/credentials/generate",
    description: "Generate username/password credentials with the same product & credit rules.",
    request: `{
  "product": "ClerX Pro root",
  "game": "FREE_FIRE",
  "deviceLimit": 1,
  "expiryDays": 7,
  "numberOfCredentials": 1
}`,
    response: `{
  "success": true,
  "credentials": [
    {
      "username": "swiftwolf1234",
      "password": "Password99",
      "product": "ClerX Pro root",
      "game": "FREE_FIRE",
      "deviceLimit": 1,
      "expiryDays": 7
    }
  ],
  "creditsUsed": 7,
  "remainingCredits": 92
}`,
  },
  {
    method: "POST",
    path: "/api/reseller/credentials/reset",
    description: "Reset HWID/device binding by username or credentialId (1 reset per 24h).",
    request: `{
  "username": "swiftwolf1234"
}`,
    response: `{
  "success": true,
  "message": "Credential has been reset successfully. Device bindings removed.",
  "devicesRemoved": 1,
  "nextResetAt": "2026-12-18T04:38:00.000Z"
}`,
  },
  {
    method: "DELETE",
    path: "/api/reseller/credentials/:id",
    description: "Permanently delete a credential by _id.",
    response: `{
  "success": true
}`,
  },
];

function ResellerProfileContent() {
  const { logout, checkBanStatus } = useResellerAuth();
  const router = useRouter();
  const { toast } = useToast();

  useResellerWebSocket();

  const [changePasswordDialog, setChangePasswordDialog] = useState(false);
  const [changeUsernameDialog, setChangeUsernameDialog] = useState(false);
  const [confirmLogoutDialog, setConfirmLogoutDialog] = useState(false);
  const [pendingAction, setPendingAction] = useState<"username" | "password" | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [createApiKeyDialog, setCreateApiKeyDialog] = useState(false);
  const [apiKeyName, setApiKeyName] = useState("");
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);
  const [revokeApiKeyDialog, setRevokeApiKeyDialog] = useState<ResellerApiKeyItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedEndpoint, setExpandedEndpoint] = useState<number | null>(0);

  const baseUrl =
    typeof window !== "undefined" ? window.location.origin : "https://your-domain.com";

  const { data: profileData, isLoading } = useQuery<{ success: boolean; profile: ProfileData }>({
    queryKey: ["/api/reseller/profile"],
    refetchInterval: 30000,
  });

  const { data: apiKeysData, isLoading: apiKeysLoading } = useQuery<{
    success: boolean;
    apiKeys: ResellerApiKeyItem[];
  }>({
    queryKey: ["/api/reseller/api-keys"],
  });

  const profile = profileData?.profile;
  const apiKeys = apiKeysData?.apiKeys || [];

  const copyText = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
    toast({ title: "Copied", description: "Copied to clipboard" });
  };

  const createApiKeyMutation = useMutation({
    mutationFn: async (name: string) => {
      return apiRequest<{ success: boolean; apiKey: ResellerApiKeyItem; rawKey: string }>(
        "POST",
        "/api/reseller/api-keys",
        { name }
      );
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/api-keys"] });
      setCreateApiKeyDialog(false);
      setApiKeyName("");
      setRevealedApiKey(data.rawKey);
      toast({
        title: "API Key Created",
        description: "Copy and store this key safely. It won't be shown again.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create API key",
        variant: "destructive",
      });
    },
  });

  const revokeApiKeyMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest("DELETE", `/api/reseller/api-keys/${id}`, {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/reseller/api-keys"] });
      setRevokeApiKeyDialog(null);
      toast({
        title: "API Key Revoked",
        description: "The API key can no longer authenticate requests.",
      });
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to revoke API key",
        variant: "destructive",
      });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async (data: { currentPassword: string; newPassword: string }) => {
      return await apiRequest("POST", "/api/reseller/profile/change-password", data);
    },
    onSuccess: () => {
      setChangePasswordDialog(false);
      resetPasswordFields();
      queryClient.clear();
      logout();
      toast({
        title: "Password Changed",
        description: "Your password has been changed. Logging out...",
      });
      router.push("/reseller/login");
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to change password",
        variant: "destructive",
      });
    },
  });

  const changeUsernameMutation = useMutation({
    mutationFn: async (data: { currentPassword: string; newUsername: string }) => {
      return await apiRequest("POST", "/api/reseller/profile/change-username", data);
    },
    onSuccess: () => {
      setChangeUsernameDialog(false);
      resetUsernameFields();
      queryClient.clear();
      logout();
      toast({
        title: "Username Changed",
        description: "Your username has been changed. Logging out...",
      });
      router.push("/reseller/login");
    },
    onError: (error: Error) => {
      toast({
        title: "Error",
        description: error.message || "Failed to change username",
        variant: "destructive",
      });
    },
  });

  const resetPasswordFields = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  };

  const resetUsernameFields = () => {
    setCurrentPassword("");
    setNewUsername("");
    setShowCurrentPassword(false);
  };

  useEffect(() => {
    if (checkBanStatus()) {
      router.push("/reseller/login");
    }
  }, [checkBanStatus, router]);

  const handleChangePassword = () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      toast({
        title: "Error",
        description: "Please fill in all fields",
        variant: "destructive",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      toast({
        title: "Error",
        description: "New passwords do not match",
        variant: "destructive",
      });
      return;
    }

    if (newPassword.length < 6) {
      toast({
        title: "Error",
        description: "New password must be at least 6 characters",
        variant: "destructive",
      });
      return;
    }

    setPendingAction("password");
    setConfirmLogoutDialog(true);
  };

  const handleChangeUsername = () => {
    if (!currentPassword || !newUsername) {
      toast({
        title: "Error",
        description: "Please fill in all fields",
        variant: "destructive",
      });
      return;
    }

    if (newUsername.length < 3) {
      toast({
        title: "Error",
        description: "Username must be at least 3 characters",
        variant: "destructive",
      });
      return;
    }

    setPendingAction("username");
    setConfirmLogoutDialog(true);
  };

  const handleConfirmAction = () => {
    setConfirmLogoutDialog(false);

    if (pendingAction === "password") {
      changePasswordMutation.mutate({ currentPassword, newPassword });
    } else if (pendingAction === "username") {
      changeUsernameMutation.mutate({ currentPassword, newUsername });
    }

    setPendingAction(null);
  };

  const resetPasswordForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);
  };

  const resetUsernameForm = () => {
    setCurrentPassword("");
    setNewUsername("");
    setShowCurrentPassword(false);
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  };

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));

    if (diffInDays === 0) return "Today";
    if (diffInDays === 1) return "Yesterday";
    if (diffInDays < 7) return `${diffInDays} days ago`;
    if (diffInDays < 30) return `${Math.floor(diffInDays / 7)} weeks ago`;
    if (diffInDays < 365) return `${Math.floor(diffInDays / 30)} months ago`;
    return `${Math.floor(diffInDays / 365)} years ago`;
  };

  const getInitials = (username: string) => {
    return username
      .split(/[\s_-]/)
      .map((part) => part.charAt(0).toUpperCase())
      .slice(0, 2)
      .join("");
  };

  const curlGenerateSnippet = `curl -X POST "${baseUrl}/api/reseller/keys/generate" \\
  -H "X-API-Key: YOUR_CLERX_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "product": "ClerX Pro root",
    "game": "FREE_FIRE",
    "deviceLimit": 1,
    "expiryDays": 1,
    "numberOfKeys": 1
  }'`;

  const curlResetSnippet = `curl -X POST "${baseUrl}/api/reseller/keys/reset" \\
  -H "X-API-Key: YOUR_CLERX_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"key": "8492017463"}'`;

  return (
    <div className="min-h-screen bg-background pb-20">
      <header className="sticky top-0 z-40 bg-gradient-to-r from-purple-500/10 via-purple-500/5 to-background border-b border-purple-500/20 backdrop-blur-sm">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-gradient-to-br from-purple-500 to-purple-500/80 shadow-lg shadow-purple-500/25">
                <FiUser className="h-5 w-5 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold bg-gradient-to-r from-purple-500 to-purple-500/70 bg-clip-text text-transparent">
                  Profile
                </h1>
                <p className="text-xs text-muted-foreground">Account Settings & Reseller API</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="p-4 space-y-4">
        {isLoading ? (
          <div className="space-y-4">
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center gap-4">
                  <Skeleton className="h-20 w-20 rounded-full" />
                  <div className="space-y-2">
                    <Skeleton className="h-6 w-32" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                </div>
              </CardContent>
            </Card>
            <div className="grid gap-3">
              {[...Array(4)].map((_, i) => (
                <Card key={i}>
                  <CardContent className="p-4">
                    <Skeleton className="h-12 w-full" />
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        ) : profile ? (
          <>
            <Card className="border-purple-500/20 bg-gradient-to-br from-purple-500/5 to-purple-500/10">
              <CardContent className="p-6">
                <div className="flex items-center gap-4">
                  <Avatar className="h-20 w-20 border-4 border-purple-500/30 shadow-xl">
                    <AvatarFallback className="bg-gradient-to-br from-purple-500 to-purple-600 text-white text-2xl font-bold">
                      {getInitials(profile.username)}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <h2 className="text-2xl font-bold text-foreground" data-testid="text-profile-username">
                      {profile.username}
                    </h2>
                    <div className="flex items-center gap-2 mt-1">
                      <Badge
                        variant={
                          profile.isBanned ? "destructive" : profile.isActive ? "default" : "secondary"
                        }
                        className={
                          profile.isBanned
                            ? ""
                            : profile.isActive
                              ? "bg-green-500/20 text-green-600 border-green-500/30"
                              : ""
                        }
                      >
                        {profile.isBanned ? "Suspended" : profile.isActive ? "Active" : "Inactive"}
                      </Badge>
                      <span className="text-sm text-muted-foreground">Reseller Account</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-3">
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-blue-500/10">
                      <FiCalendar className="h-5 w-5 text-blue-500" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm text-muted-foreground">Account Created</p>
                      <p className="font-semibold" data-testid="text-profile-created">
                        {formatDate(profile.createdAt)}
                      </p>
                      <p className="text-xs text-muted-foreground">{formatTimeAgo(profile.createdAt)}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-green-500/10">
                      <FiDollarSign className="h-5 w-5 text-green-500" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm text-muted-foreground">Available Credits</p>
                      <p className="text-2xl font-bold text-green-500" data-testid="text-profile-credits">
                        {profile.credits}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-orange-500/10">
                      <FiTag className="h-5 w-5 text-orange-500" />
                    </div>
                    <div className="flex-1">
                      <p className="text-sm text-muted-foreground">Referral Token Used</p>
                      <p className="font-mono text-sm font-semibold" data-testid="text-profile-referral">
                        {profile.referralTokenUsed}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Reseller API Key Management */}
            <Card className="border-primary/20">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <FiShield className="h-4 w-4 text-primary" />
                      Reseller API Keys
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Automate key generation, HWID resets, and management ({apiKeys.length}/5 used)
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      setApiKeyName("");
                      setCreateApiKeyDialog(true);
                    }}
                    disabled={apiKeys.length >= 5}
                    data-testid="button-create-api-key"
                  >
                    <FiPlus className="h-4 w-4 mr-1" />
                    New Key
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {revealedApiKey && (
                  <div className="p-3 rounded-lg border border-green-500/30 bg-green-500/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-green-400">
                        New API Key Created — Copy it now (shown only once)
                      </p>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-6 text-xs"
                        onClick={() => setRevealedApiKey(null)}
                      >
                        Dismiss
                      </Button>
                    </div>
                    <div className="flex items-center gap-2 bg-background/80 p-2 rounded border border-border">
                      <code
                        className="text-xs font-mono text-primary break-all flex-1"
                        data-testid="text-revealed-api-key"
                      >
                        {revealedApiKey}
                      </code>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0"
                        onClick={() => copyText(revealedApiKey, "revealed-api-key")}
                        data-testid="button-copy-revealed-api-key"
                      >
                        {copiedId === "revealed-api-key" ? (
                          <FiCheck className="h-4 w-4 text-green-500" />
                        ) : (
                          <FiCopy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </div>
                )}

                {apiKeysLoading ? (
                  <Skeleton className="h-16 w-full" />
                ) : apiKeys.length === 0 ? (
                  <div className="p-4 rounded-lg bg-muted/30 text-center">
                    <p className="text-sm text-muted-foreground">No API keys created yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Create an API key to generate and reset keys from your own bot or script
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {apiKeys.map((k) => (
                      <div
                        key={k._id}
                        className="flex items-center justify-between gap-2 p-3 rounded-lg bg-muted/40 border border-border/50"
                        data-testid={`api-key-item-${k._id}`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-medium">{k.name}</span>
                            <code className="text-xs font-mono text-primary bg-primary/10 px-1.5 py-0.5 rounded">
                              {k.keyPrefix}
                            </code>
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-1">
                            Created {formatDate(k.createdAt)} •{" "}
                            {k.lastUsedAt ? `Last used ${formatTimeAgo(k.lastUsedAt)}` : "Never used"}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive shrink-0"
                          onClick={() => setRevokeApiKeyDialog(k)}
                          title="Revoke API Key"
                          data-testid={`button-revoke-api-key-${k._id}`}
                        >
                          <FiTrash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Reseller API Documentation */}
            <Card className="border-primary/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <FiCode className="h-4 w-4 text-primary" />
                  Reseller API Documentation
                </CardTitle>
                <CardDescription className="text-xs">
                  Authenticate every request with <code className="text-primary">X-API-Key: clerx_...</code>{" "}
                  or <code className="text-primary">Authorization: Bearer clerx_...</code>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between gap-2 p-2.5 bg-muted/50 rounded-lg">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Base URL</p>
                    <code className="text-xs font-mono text-primary truncate block">{baseUrl}</code>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() => copyText(baseUrl, "reseller-base-url")}
                  >
                    {copiedId === "reseller-base-url" ? (
                      <FiCheck className="h-4 w-4 text-green-500" />
                    ) : (
                      <FiCopy className="h-4 w-4" />
                    )}
                  </Button>
                </div>

                <div className="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-1 text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground">API Rules & Limits</p>
                  <p>• Products &amp; Games: <code className="text-foreground">ClerX Pro root</code> (<code className="text-foreground">FREE_FIRE</code>) or <code className="text-foreground">ClerX Evo</code> (<code className="text-foreground">EVO_REBORN</code>) · Device Limit: <code className="text-foreground">1</code></p>
                  <p>• Durations & Credits: <code className="text-foreground">1d = 1 cr (₹15)</code>, <code className="text-foreground">3d = 3 cr (₹45)</code>, <code className="text-foreground">7d = 7 cr (₹105)</code>, <code className="text-foreground">30d = 30 cr (₹450)</code></p>
                  <p>• HWID Reset Limit: <code className="text-foreground">1 reset per 24 hours</code> per key/credential (HTTP <code className="text-foreground">429</code> if exceeded)</p>
                  <p>• Pause/Unpause and Account Credential changes are restricted (not permitted via API key)</p>
                </div>

                <div className="space-y-2">
                  {resellerApiEndpoints.map((ep, index) => (
                    <div key={ep.path + ep.method} className="rounded-lg border border-border/60 bg-card/50 p-3">
                      <button
                        type="button"
                        className="w-full text-left"
                        onClick={() => setExpandedEndpoint(expandedEndpoint === index ? null : index)}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge
                                variant={
                                  ep.method === "GET"
                                    ? "secondary"
                                    : ep.method === "DELETE"
                                      ? "destructive"
                                      : "default"
                                }
                                className="text-[10px]"
                              >
                                {ep.method}
                              </Badge>
                              <code className="text-xs font-mono break-all">{ep.path}</code>
                            </div>
                            <p className="text-xs text-muted-foreground mt-1">{ep.description}</p>
                          </div>
                          {expandedEndpoint === index ? (
                            <FiChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                          ) : (
                            <FiChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                          )}
                        </div>
                      </button>

                      {expandedEndpoint === index && (
                        <div className="mt-3 pt-3 border-t border-border/50 space-y-2">
                          {ep.request && (
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-[11px] font-medium">Request Body</span>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 text-[11px]"
                                  onClick={() => copyText(ep.request!, `req-${index}`)}
                                >
                                  {copiedId === `req-${index}` ? (
                                    <FiCheck className="h-3 w-3 mr-1 text-green-500" />
                                  ) : (
                                    <FiCopy className="h-3 w-3 mr-1" />
                                  )}
                                  Copy
                                </Button>
                              </div>
                              <pre className="text-[11px] font-mono p-2.5 bg-muted/60 rounded overflow-x-auto">
                                {ep.request}
                              </pre>
                            </div>
                          )}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-[11px] font-medium">Response</span>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 text-[11px]"
                                onClick={() => copyText(ep.response, `res-${index}`)}
                              >
                                {copiedId === `res-${index}` ? (
                                  <FiCheck className="h-3 w-3 mr-1 text-green-500" />
                                ) : (
                                  <FiCopy className="h-3 w-3 mr-1" />
                                )}
                                Copy
                              </Button>
                            </div>
                            <pre className="text-[11px] font-mono p-2.5 bg-muted/60 rounded overflow-x-auto">
                              {ep.response}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-3 pt-2 border-t border-border/50">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium">cURL — Generate Key</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 text-xs"
                        onClick={() => copyText(curlGenerateSnippet, "curl-gen")}
                      >
                        {copiedId === "curl-gen" ? (
                          <FiCheck className="h-3 w-3 mr-1 text-green-500" />
                        ) : (
                          <FiCopy className="h-3 w-3 mr-1" />
                        )}
                        Copy
                      </Button>
                    </div>
                    <pre className="text-[11px] font-mono p-2.5 bg-muted/60 rounded overflow-x-auto whitespace-pre-wrap">
                      {curlGenerateSnippet}
                    </pre>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium">cURL — Reset Key HWID (1x / 24h)</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 text-xs"
                        onClick={() => copyText(curlResetSnippet, "curl-reset")}
                      >
                        {copiedId === "curl-reset" ? (
                          <FiCheck className="h-3 w-3 mr-1 text-green-500" />
                        ) : (
                          <FiCopy className="h-3 w-3 mr-1" />
                        )}
                        Copy
                      </Button>
                    </div>
                    <pre className="text-[11px] font-mono p-2.5 bg-muted/60 rounded overflow-x-auto whitespace-pre-wrap">
                      {curlResetSnippet}
                    </pre>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <FiLock className="h-4 w-4 text-primary" />
                  Account Security
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button
                  variant="outline"
                  className="w-full justify-start gap-3"
                  onClick={() => {
                    resetUsernameForm();
                    setChangeUsernameDialog(true);
                  }}
                  data-testid="button-change-username"
                >
                  <FiEdit2 className="h-4 w-4" />
                  Change Username
                </Button>
                <Button
                  variant="outline"
                  className="w-full justify-start gap-3"
                  onClick={() => {
                    resetPasswordForm();
                    setChangePasswordDialog(true);
                  }}
                  data-testid="button-change-password"
                >
                  <FiKey className="h-4 w-4" />
                  Change Password
                </Button>
              </CardContent>
            </Card>

            <Card className="border-yellow-500/20 bg-yellow-500/5">
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-yellow-500/10">
                    <FiAlertCircle className="h-5 w-5 text-yellow-500" />
                  </div>
                  <div>
                    <p className="font-medium text-yellow-600">Security Notice</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      Changing your username or password will log you out from all web sessions immediately.
                      Keep your Reseller API Keys private and revoke any key if compromised.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="p-6 text-center">
              <p className="text-muted-foreground">Failed to load profile data</p>
            </CardContent>
          </Card>
        )}
      </main>

      {/* Create API Key Dialog */}
      <Dialog open={createApiKeyDialog} onOpenChange={setCreateApiKeyDialog}>
        <DialogContent className="max-w-[90vw] sm:max-w-md rounded-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FiShield className="h-5 w-5 text-primary" />
              Create Reseller API Key
            </DialogTitle>
            <DialogDescription>
              Give your API key a label (e.g. Telegram Bot, Storefront). It inherits your account credits and limits.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="api-key-name">Key Name</Label>
              <Input
                id="api-key-name"
                value={apiKeyName}
                onChange={(e) => setApiKeyName(e.target.value)}
                placeholder="e.g., My Store Bot"
                maxLength={40}
                data-testid="input-api-key-name"
              />
            </div>
          </div>
          <DialogFooter className="flex-row gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setCreateApiKeyDialog(false)}>
              Cancel
            </Button>
            <Button
              className="flex-1"
              onClick={() => createApiKeyMutation.mutate(apiKeyName.trim() || "Default Key")}
              disabled={createApiKeyMutation.isPending}
              data-testid="button-confirm-create-api-key"
            >
              {createApiKeyMutation.isPending ? (
                <FiLoader className="h-4 w-4 animate-spin" />
              ) : (
                "Create Key"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revoke API Key Dialog */}
      <AlertDialog
        open={!!revokeApiKeyDialog}
        onOpenChange={(open) => !open && setRevokeApiKeyDialog(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke API Key</AlertDialogTitle>
            <AlertDialogDescription>
              Revoking <strong>{revokeApiKeyDialog?.name}</strong> ({revokeApiKeyDialog?.keyPrefix}) will immediately block all integrations using it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                revokeApiKeyDialog && revokeApiKeyMutation.mutate(revokeApiKeyDialog._id)
              }
            >
              Revoke Key
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={changeUsernameDialog} onOpenChange={setChangeUsernameDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FiEdit2 className="h-5 w-5 text-primary" />
              Change Username
            </DialogTitle>
            <DialogDescription>
              Enter your current password and new username. You will be logged out after changing.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="current-password-username">Current Password</Label>
              <div className="relative w-full">
                <Input
                  id="current-password-username"
                  type={showCurrentPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="pr-10"
                  data-testid="input-current-password-username"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 appearance-none border-0 bg-transparent p-1 text-muted-foreground hover:text-foreground z-50 cursor-pointer w-auto"
                  tabIndex={-1}
                  data-testid="button-toggle-password-username"
                >
                  {showCurrentPassword ? (
                    <FiEyeOff className="h-5 w-5" />
                  ) : (
                    <FiEye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-username">New Username</Label>
              <Input
                id="new-username"
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Enter new username (min 3 characters)"
                data-testid="input-new-username"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setChangeUsernameDialog(false)}
              data-testid="button-cancel-username"
            >
              Cancel
            </Button>
            <Button
              onClick={handleChangeUsername}
              disabled={changeUsernameMutation.isPending}
              data-testid="button-confirm-username"
            >
              {changeUsernameMutation.isPending ? "Changing..." : "Change Username"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={changePasswordDialog} onOpenChange={setChangePasswordDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FiKey className="h-5 w-5 text-primary" />
              Change Password
            </DialogTitle>
            <DialogDescription>
              Enter your current password and choose a new password. You will be logged out after changing.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="current-password">Current Password</Label>
              <div className="relative w-full">
                <Input
                  id="current-password"
                  type={showCurrentPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current password"
                  className="pr-10"
                  data-testid="input-current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 appearance-none border-0 bg-transparent p-1 text-muted-foreground hover:text-foreground z-50 cursor-pointer w-auto"
                  tabIndex={-1}
                  data-testid="button-toggle-password-username"
                >
                  {showCurrentPassword ? (
                    <FiEyeOff className="h-5 w-5" />
                  ) : (
                    <FiEye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="new-password">New Password</Label>
              <div className="relative w-full">
                <Input
                  id="new-password"
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password (min 6 characters)"
                  className="pr-10"
                  data-testid="input-new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 appearance-none border-0 bg-transparent p-1 text-muted-foreground hover:text-foreground z-50 cursor-pointer w-auto"
                  tabIndex={-1}
                  data-testid="button-toggle-password-new"
                >
                  {showNewPassword ? <FiEyeOff className="h-5 w-5" /> : <FiEye className="h-5 w-5" />}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-password">Confirm New Password</Label>
              <div className="relative w-full">
                <Input
                  id="confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="pr-10"
                  data-testid="input-confirm-password"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-1 top-1/2 -translate-y-1/2 appearance-none border-0 bg-transparent p-1 text-muted-foreground hover:text-foreground z-50 cursor-pointer w-auto"
                  tabIndex={-1}
                  data-testid="button-toggle-password-confirm"
                >
                  {showConfirmPassword ? (
                    <FiEyeOff className="h-5 w-5" />
                  ) : (
                    <FiEye className="h-5 w-5" />
                  )}
                </button>
              </div>
            </div>
            {newPassword && confirmPassword && newPassword !== confirmPassword && (
              <p className="text-sm text-destructive flex items-center gap-1">
                <FiAlertCircle className="h-4 w-4" />
                Passwords do not match
              </p>
            )}
            {newPassword && newPassword === confirmPassword && (
              <p className="text-sm text-green-500 flex items-center gap-1">
                <FiCheck className="h-4 w-4" />
                Passwords match
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setChangePasswordDialog(false)}
              data-testid="button-cancel-password"
            >
              Cancel
            </Button>
            <Button
              onClick={handleChangePassword}
              disabled={changePasswordMutation.isPending || newPassword !== confirmPassword}
              data-testid="button-confirm-password"
            >
              {changePasswordMutation.isPending ? "Changing..." : "Change Password"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmLogoutDialog} onOpenChange={setConfirmLogoutDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Changes</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingAction === "username"
                ? "Changing your username will log you out from all devices. You will need to login again with your new username."
                : "Changing your password will log you out from all devices. You will need to login again with your new password."}
              <br />
              <br />
              <strong>This action cannot be undone.</strong>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => setPendingAction(null)}
              data-testid="button-cancel-confirm"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmAction} data-testid="button-confirm-logout">
              Confirm & Logout
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ResellerNav />
    </div>
  );
}

export default function ResellerProfilePage() {
  return (
    <ResellerRoute>
      <ResellerProfileContent />
    </ResellerRoute>
  );
}
