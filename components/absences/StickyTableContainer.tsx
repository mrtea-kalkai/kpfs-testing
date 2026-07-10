"use client";

import React from "react";

/**
 * Scroll container that produces a sticky table header, mirroring the
 * implementation used on /stammdaten/mitarbeiter.
 *
 * Wrap a shadcn <Table> (or any table) in this component. The container
 * provides a single vertical scroll area with a max-height; combined with
 * the `stickyHeaderClass` applied to the <TableHeader>, the header row stays
 * pinned to the top while the body scrolls.
 */
export function StickyTableContainer({
  children,
  className = "",
  maxHeight = "calc(100vh - 360px)",
}: {
  children: React.ReactNode;
  className?: string;
  maxHeight?: string;
}) {
  return (
    <div
      className={`overflow-auto border border-gray-200 rounded-md bg-white ${className}`}
      style={{ maxHeight }}
    >
      {children}
    </div>
  );
}

/**
 * className to apply to a shadcn <TableHeader> so its header row becomes
 * sticky inside a <StickyTableContainer>.
 */
export const stickyHeaderClass =
  "sticky top-0 z-0 bg-gray-100 shadow-[0_2px_6px_-1px_rgba(0,0,0,0.12)] [&_th]:bg-gray-100 [&_th]:text-gray-800 [&_th.cursor-pointer:hover]:bg-gray-200";
