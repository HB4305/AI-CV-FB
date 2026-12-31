// The drop zone and, once a file is chosen, its upload progress.
import { useEffect, useState } from "react";
import { useText } from "../i18n";

type Props = {
  onFile: (file: File) => void;
  chosen?: File; // waiting to be sent
  reading?: { file: { name: string; size: number }; percent: number };
};

function formatSize(bytes: number): string {
  const megabytes = bytes / 1024 / 1024;
  if (megabytes >= 1) return `${megabytes.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function UploadArea({ onFile, chosen, reading }: Props) {
  const text = useText();
  const [dragCount, setDragCount] = useState(0);
  const over = dragCount > 0;

  // Block drops anywhere on the page so the browser does not open the PDF.
  useEffect(() => {
    const stop = (event: DragEvent) => event.preventDefault();
    document.addEventListener("dragover", stop);
    document.addEventListener("drop", stop);
    return () => {
      document.removeEventListener("dragover", stop);
      document.removeEventListener("drop", stop);
    };
  }, []);

  if (reading) {
    const { file, percent } = reading;
    return (
      <div className="rounded-xl border border-slate-300 bg-white p-6">
        <p className="font-medium wrap-anywhere">{`${file.name} · ${formatSize(file.size)}`}</p>
        <progress className="mt-3 w-full" value={percent} max={100} aria-label={text.uploadProgress} />
        <p role="status" className="mt-2 text-slate-600">
          {percent < 100 ? text.uploading(percent) : text.readingCv}
        </p>
      </div>
    );
  }

  // A label around the input: clicking anywhere opens the file picker, and the
  // input can still be reached with the keyboard.
  return (
    <label
      className={`flex ${chosen ? "min-h-24" : "min-h-48"} cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center short:min-h-24 short:p-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue-700 ${over ? "border-blue-700 bg-blue-50" : "border-slate-500 bg-white hover:border-blue-700"}`}
      onDragEnter={(event) => {
        event.preventDefault();
        setDragCount((c) => c + 1);
      }}
      onDragLeave={() => setDragCount((c) => c - 1)}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        setDragCount(0);
        const file = event.dataTransfer.files[0];
        if (file) onFile(file);
      }}
    >
      {chosen ? (
        <>
          <span className="text-lg font-medium wrap-anywhere">{`${chosen.name} · ${formatSize(chosen.size)}`}</span>
          <span className="link text-sm">{text.chooseAnother}</span>
        </>
      ) : (
        <>
          <span className="text-lg font-medium">{text.choosePdf}</span>
          <span className="text-sm text-slate-600">{text.uploadLimits}</span>
        </>
      )}
      <input
        type="file"
        accept="application/pdf"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = ""; // or choosing the same file again does nothing
        }}
      />
    </label>
  );
}
