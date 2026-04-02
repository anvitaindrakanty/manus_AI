"use client";

import Image from "next/image";
import { signIn } from "next-auth/react";

 function LoginPage() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black px-4">
      <div className="flex flex-col items-center gap-6 text-center sm:items-start sm:text-left">
        
        <h1 className="max-w-xs text-3xl font-semibold leading-10 tracking-tight text-black dark:text-zinc-50">
          Welcome back
        </h1>

        <p className="text-gray-600 dark:text-gray-400 mb-4">
          Sign in to continue to your account
        </p>

        <button
          onClick={() => signIn("google", { callbackUrl: "/chat" })}
          className="flex items-center gap-3 px-4 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-100 dark:bg-zinc-900 dark:border-zinc-700 dark:hover:bg-zinc-800 transition cursor-pointer"
        >
          <Image src="/icons/google.svg" alt="Google" width={24} height={24} />
          <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
            Continue with Google
          </span>
        </button>

      </div>
    </div>
  );
}
export default LoginPage
