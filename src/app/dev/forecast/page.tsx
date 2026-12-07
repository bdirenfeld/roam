import { notFound } from "next/navigation";
import { devPreviewAllowed } from "../phone/devOnly";
import ForecastPreview from "./ForecastPreview";

// Dev only: the phone's open forecast over made-up weather (the phone viewer
// blocks Open-Meteo, so /dev/phone/day never shows one).
//   /dev/forecast?case=steady    one sky all day, no rain: time + temperature only
//   /dev/forecast?case=changing  sun, then afternoon rain: icons and rain chances
//   /dev/forecast?case=today     as changing, with 2p marked "Now"
//   add &closed=1 to see it shut
export default function Page({ searchParams }: { searchParams: { case?: string; closed?: string } }) {
  if (!devPreviewAllowed()) notFound();
  return <ForecastPreview which={searchParams.case ?? "changing"} closed={searchParams.closed === "1"} />;
}
