"use client";

import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { resolveProfileMediaUrl } from "@/lib/profile-media/client";

export function ProfileMediaImage({
  value,
  kind,
  ownerId,
  alt = "",
  width,
  height,
  className,
  fallback,
}: {
  value: string | null | undefined;
  kind: "avatar" | "cover";
  ownerId?: string;
  alt?: string;
  width: number;
  height: number;
  className?: string;
  fallback?: ReactNode;
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void resolveProfileMediaUrl(value, kind, ownerId).then((url) => {
      if (!cancelled) setResolvedUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [kind, ownerId, value]);

  if (!resolvedUrl) return <>{fallback ?? null}</>;

  return (
    <Image
      src={resolvedUrl}
      alt={alt}
      width={width}
      height={height}
      unoptimized
      className={className}
    />
  );
}
