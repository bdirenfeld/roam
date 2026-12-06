import { notFound } from "next/navigation";
import { devPreviewAllowed } from "../phone/devOnly";
import FxPreview from "./FxPreview";

// Dev only: look at one once-a-day animation over a stand-in phone screen.
//   /dev/fx?kind=snow        plays it (tap to replay)
//   /dev/fx?kind=snow&t=2.5  holds the frame at 2.5 seconds
export default function Page({ searchParams }: { searchParams: { kind?: string; t?: string } }) {
  if (!devPreviewAllowed()) notFound();
  return <FxPreview kind={searchParams.kind ?? "rain"} t={searchParams.t} />;
}
