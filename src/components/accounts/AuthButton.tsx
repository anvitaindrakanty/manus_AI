"use client";
import { useEffect, useMemo, useState } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { LogOut } from "lucide-react";
import { getSession, signIn, signOut, useSession } from "next-auth/react";

type UserAvatarProps = {
  user: {
    name?: string | null;
    email?: string | null;
    id?: string | null;
    image?: string | null;
  };
};

function UserAvatar({ user }: UserAvatarProps) {
  const fallback =
    user.name?.trim()?.charAt(0)?.toUpperCase() ||
    user.email?.trim()?.charAt(0)?.toUpperCase() ||
    user.id?.trim()?.charAt(0)?.toUpperCase() ||
    "U";

  return (
    <Avatar className="h-9 w-9">
      <AvatarImage src={user.image ?? undefined} alt={user.name ?? "User"} />
      <AvatarFallback>{fallback}</AvatarFallback>
    </Avatar>
  );
}

function looksLikeEmail(value: string) {
  return value.includes("@");
}

export default function AuthButton({
  compact = false,
  fallbackIdentity = "",
}: {
  compact?: boolean;
  fallbackIdentity?: string;
}) {
  const { data: session, status } = useSession();
  const [resolvedUser, setResolvedUser] = useState<{
    name?: string | null;
    email?: string | null;
    id?: string | null;
    image?: string | null;
  } | null>(null);

  useEffect(() => {
    if (session?.user) return;

    let active = true;
    getSession()
      .then((fresh) => {
        if (!active) return;
        setResolvedUser((fresh?.user as typeof resolvedUser) ?? null);
      })
      .catch(() => {
        if (active) setResolvedUser(null);
      });

    return () => {
      active = false;
    };
  }, [session]);

  const effectiveUser = useMemo(() => {
    if (session?.user) return session.user as typeof resolvedUser;
    if (resolvedUser) return resolvedUser;
    const sessionRecord = session as Record<string, unknown> | null | undefined;
    const sessionUser = (sessionRecord?.user as Record<string, unknown> | undefined) ?? undefined;
    const sessionIdentity =
      (sessionUser?.email as string | undefined)?.trim() ||
      (sessionUser?.id as string | undefined)?.trim() ||
      (sessionRecord?.email as string | undefined)?.trim() ||
      (sessionRecord?.userId as string | undefined)?.trim() ||
      "";

    if (status === "authenticated") {
      const identity = sessionIdentity || fallbackIdentity;
      return {
        name: "Signed in",
        email: identity || null,
        id: identity || null,
        image: null,
      };
    }

    if (fallbackIdentity) {
      return {
        name: null,
        email: fallbackIdentity,
        id: fallbackIdentity,
        image: null,
      };
    }
    return null;
  }, [session, status, resolvedUser, fallbackIdentity]);

  if (status === "loading") {
    return (
      <div className="flex h-11 items-center gap-3 rounded-lg bg-slate-100/70 px-2 animate-pulse">
        <div className="h-9 w-9 rounded-full bg-slate-200" />
        <div className="min-w-0 flex-1">
          <div className="h-3 w-28 rounded bg-slate-200" />
          <div className="mt-1 h-2.5 w-20 rounded bg-slate-200" />
        </div>
      </div>
    );
  }

  if (!effectiveUser) {
    return (
      <div className="flex w-full items-center gap-3 rounded-lg px-2 py-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Open account menu"
              className="rounded-full p-0.5 ring-1 ring-slate-200 hover:ring-slate-300"
            >
              <Avatar className="h-9 w-9">
                <AvatarFallback>U</AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="text-xs font-normal text-slate-500">
              You are currently signed out
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => signIn(undefined, { callbackUrl: "/chat" })}>
              Sign in
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="min-w-0 flex-1 text-left">
          <p className="truncate text-sm font-medium text-slate-900">Not signed in</p>
          <button
            type="button"
            onClick={() => signIn(undefined, { callbackUrl: "/chat" })}
            className="truncate text-xs text-blue-600 hover:underline"
          >
            Sign in
          </button>
        </div>
      </div>
    );
  }

  const userId = (effectiveUser as { id?: string | null })?.id?.trim() || "";
  const rawName = effectiveUser.name?.trim() || "";
  const emailCandidate = effectiveUser.email?.trim() || "";
  const fallbackCandidate = fallbackIdentity.trim();
  const displayIdentity = [
    looksLikeEmail(emailCandidate) ? emailCandidate : "",
    looksLikeEmail(userId) ? userId : "",
    looksLikeEmail(fallbackCandidate) ? fallbackCandidate : "",
  ].find(Boolean) || "";
  const userEmail =
    displayIdentity ||
    (status === "authenticated" || userId || fallbackCandidate
      ? "Signed in"
      : "No email");
  const userName =
    rawName && rawName.toLowerCase() !== "user"
      ? rawName
      : userEmail;

  if (!compact) {
    return (
      <div className="flex w-full items-center gap-3 rounded-lg px-2 py-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Open account menu"
              className="rounded-full p-0.5 ring-1 ring-slate-200 hover:ring-slate-300"
            >
              <UserAvatar user={effectiveUser} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="space-y-0.5">
              <div className="truncate text-sm font-medium">{userName}</div>
              <div className="truncate text-xs font-normal text-slate-500">{userEmail}</div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="text-red-600 focus:text-red-600"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="min-w-0 flex-1 text-left">
          <p className="truncate text-sm font-medium text-slate-900">{userEmail}</p>
          <p className="truncate text-xs text-slate-500">Personal account</p>
        </div>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Open account menu"
          className="rounded-full p-0.5 ring-1 ring-slate-200 hover:ring-slate-300"
        >
          <UserAvatar user={effectiveUser} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="space-y-0.5">
          <div className="truncate text-sm font-medium">{userName}</div>
          <div className="truncate text-xs font-normal text-slate-500">{userEmail}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="text-red-600 focus:text-red-600"
        >
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
