"use client";

import BaseModal from "./BaseModal";

type ViewReportModalProps = {
  isOpen: boolean;
  onClose: () => void;
  report: string;
  title?: string;
};

export default function ViewReportModal({
  isOpen,
  onClose,
  report,
  title = "Report",
}: ViewReportModalProps) {
  return (
    <BaseModal isOpen={isOpen} onClose={onClose} title={title} maxWidthClassName="max-w-4xl">
      <pre className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
        {report || "No report available."}
      </pre>
    </BaseModal>
  );
}
