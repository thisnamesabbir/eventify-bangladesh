"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";

type ModalState = { title: string; content: ReactNode };
type ModalContextValue = {
  openModal: (title: string, content: ReactNode) => void;
  closeModal: () => void;
};

const ModalContext = createContext<ModalContextValue | null>(null);

export function ModalProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [modal, setModal] = useState<ModalState | null>(null);

  return (
    <ModalContext.Provider
      value={{
        openModal: (title, content) => setModal({ title, content }),
        closeModal: () => setModal(null),
      }}
    >
      {children}
      <Dialog.Root open={Boolean(modal)} onOpenChange={(open) => !open && setModal(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay fixed inset-0 z-50 bg-black/55" />
          <Dialog.Content className="dialog-content fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-[var(--surface)] p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between gap-4">
              <Dialog.Title className="text-lg font-semibold">{modal?.title}</Dialog.Title>
              <Dialog.Close
                aria-label="Close dialog"
                className="grid size-9 shrink-0 place-items-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface-raised)] hover:text-[var(--foreground)]"
              >
                <X size={18} />
              </Dialog.Close>
            </div>
            {modal?.content}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </ModalContext.Provider>
  );
}

export function useModal() {
  const context = useContext(ModalContext);
  if (!context) throw new Error("useModal must be used within ModalProvider");
  return context;
}