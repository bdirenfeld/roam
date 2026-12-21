"use client";

import { getWeatherCategory, WeatherIcon, type DayWeather } from "@/lib/weather";
import { conditionText, sunsetLabel } from "@/lib/weather/conditionText";

/** The sunset mark: a sun going down behind a line. */
function SunsetMark({ size = 12 }: { size?: number }) {
  return (
    <svg
      data-testid="weather-sunset-mark"
      role="img"
      aria-label="Sunset"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="#B7791F"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="flex-shrink-0"
    >
      <path d="M12 10V2M5.2 11.2l1.4 1.4M2 18h2M20 18h2M17.4 12.6l1.4-1.4M22 22H2M16 6l-4 4-4-4M16 18a4 4 0 0 0-8 0" />
    </svg>
  );
}

// ── The weather line under the date ───────────────────────────────────────
// Sky, high / low, the day's one note, then the sunset (7 Dec 2026). On the
// phone (`target` given) the line sits between the header's buttons, so it has
// no arrow at the end and no dot before the sunset; the note is what gives way
// if a line is ever too long. A tap opens the forecast.
export default function WeatherSubtitle({
  weather,
  expanded,
  onToggle,
  controlsId,
  target,
  bar = false,
}: {
  weather: DayWeather | null;
  expanded: boolean;
  onToggle: () => void;
  controlsId: string;
  /** Classes for an invisible, larger tap area (the phone header's). */
  target?: string;
  /** Under the day map on a phone (21 Dec 2026): "☀ 32° · sunset 7:57", the size of the month beside it. */
  bar?: boolean;
}) {
  if (!weather) {
    // Reserve height so the header never resizes on data arrival
    return <div className="h-[13px]" />;
  }

  if (bar) {
    const sunset = sunsetLabel(weather.sunset);
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls={controlsId}
        aria-label="Toggle weather forecast"
        data-testid="weather-line"
        className="relative flex items-center gap-[5px] h-11 min-w-0 text-[14.5px] font-medium tabular-nums whitespace-nowrap"
        style={{ color: "#6B6E7B" }}
      >
        <span aria-hidden className="text-[#B9BBC3]">·</span>
        <WeatherIcon category={getWeatherCategory(weather.condition_code)} size={17} />
        <span>{weather.high_c}°</span>
        {sunset && (
          <>
            <span aria-hidden className="text-[#B9BBC3]">·</span>
            <SunsetMark size={16} />
            <span data-testid="weather-sunset">{sunset}</span>
          </>
        )}
      </button>
    );
  }

  const phone = !!target;
  const category = getWeatherCategory(weather.condition_code);
  const note = conditionText(weather);
  const sunset = sunsetLabel(weather.sunset);

  return (
    <button
      onClick={onToggle}
      aria-expanded={expanded}
      aria-controls={controlsId}
      aria-label="Toggle weather forecast"
      data-testid="weather-line"
      className="relative pointer-events-auto flex items-center gap-1 rounded-[4px] transition-colors max-w-[calc(100%+16px)]"
      style={{
        // 3 px a side on the phone: the longest notes plus the sunset need the room.
        padding: phone ? "2px 3px" : "2px 6px",
        background: expanded ? "rgba(196,98,45,0.08)" : "transparent",
      }}
    >
      {target && <span aria-hidden="true" data-testid="weather-target" className={target} />}
      <WeatherIcon category={category} />
      <span className="text-[11px] font-medium leading-none text-activity/50 tabular-nums whitespace-nowrap">
        {weather.high_c}° / {weather.low_c}°
      </span>
      {note && (
        <>
          <div className="w-[2px] h-[2px] rounded-full bg-activity/30 flex-shrink-0" />
          <span data-testid="weather-note" className="text-[11px] font-medium leading-none text-activity/50 truncate min-w-0 max-w-[110px]">
            {note}
          </span>
        </>
      )}
      {sunset && (
        <>
          {!phone && <div className="w-[2px] h-[2px] rounded-full bg-activity/30 flex-shrink-0" />}
          <span className={`flex items-center gap-1 flex-shrink-0 ${phone ? "ml-[3px]" : ""}`}>
            <SunsetMark />
            <span data-testid="weather-sunset" className="text-[11px] font-medium leading-none text-activity/50 tabular-nums whitespace-nowrap">
              {sunset}
            </span>
          </span>
        </>
      )}
      {!phone && (
        <span
          aria-hidden
          className="text-[8px] text-activity/40 ml-px transition-transform duration-200"
          style={{ transform: expanded ? "rotate(180deg)" : "none" }}
        >
          ▾
        </span>
      )}
    </button>
  );
}
