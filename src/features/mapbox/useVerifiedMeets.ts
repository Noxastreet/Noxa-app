import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Linking } from "react-native";
import type { MapboxEvent } from "./types";
import { parseMeetPins, type MeetPin } from "./meetPins";

const origin = "https://noxastreetapp.com";
const empty: MeetPin[] = [];

export function useVerifiedMeets(active: boolean, locale: string) {
  const [rows, setRows] = useState(empty);
  useEffect(() => {
    if (!active) { setRows(empty); return; }
    let disposed = false;
    let controller: AbortController | undefined;
    let expiry: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      const current = new AbortController();
      controller = current;
      const timeout = setTimeout(() => current.abort(), 9000);
      try {
        const response = await fetch(origin + "/api/meets/map", {
          signal: current.signal, credentials: "omit", redirect: "error",
        });
        if (!response.ok) throw Error("Unavailable");
        const pins = parseMeetPins(await response.json(), locale, Date.now());
        if (disposed || current.signal.aborted) return;
        setRows(pins);
        clearTimeout(expiry);
        function expire() {
          const now = Date.now();
          const remaining = pins.filter(pin => pin.until > now);
          setRows(remaining);
          schedule(remaining, now);
        }
        function schedule(items: MeetPin[], now: number) {
          const delay = Math.min(...items.map(pin => pin.until)) - now;
          if (delay < 310000) expiry = setTimeout(expire, Math.max(0, delay));
        }
        schedule(pins, Date.now());
      } catch {
        if (!disposed) setRows(empty);
      } finally { clearTimeout(timeout); }
    }
    void refresh();
    const timer = setInterval(refresh, 300000);
    return () => { disposed = true; controller?.abort(); clearInterval(timer); clearTimeout(expiry); };
  }, [active, locale]);

  const pins = useMemo(() => {
    const places = new Set<string>();
    return rows.filter(pin => {
      const key = pin.latitude + "," + pin.longitude;
      if (places.has(key)) return false;
      places.add(key);
      return true;
    });
  }, [rows]);

  const open = useCallback((event: MapboxEvent) => {
    if (!event.id.startsWith("meets:")) return false;
    const matches = rows.filter(pin => pin.latitude === event.latitude && pin.longitude === event.longitude);
    const el = locale.startsWith("el"), ru = locale.startsWith("ru");
    function show(i: number) {
      const pin = matches[i];
      if (!pin || pin.until <= Date.now()) return;
      const date = new Date(pin.start).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });
      Alert.alert(pin.title, "NOXA Meets · " + date + "\n" + pin.venue, [
        { text: ru ? "Закрыть" : el ? "Κλείσιμο" : "Close", style: "cancel" },
        ...(matches.length > 1 ? [{ text: ru ? "Далее" : el ? "Επόμενο" : "Next", onPress: () => show((i + 1) % matches.length) }] : []),
        { text: ru ? "Подробнее" : el ? "Λεπτομέρειες" : "Details", onPress: () => {
          void Linking.openURL(origin + (el ? "/el" : "") + "/meets/" + pin.slug)
            .catch(() => Alert.alert("NOXA Meets", ru ? "Страница недоступна" : el ? "Η σελίδα δεν είναι διαθέσιμη" : "Page unavailable"));
        } },
      ]);
    }
    show(0);
    return true;
  }, [rows, locale]);
  return { pins: active ? pins : empty, open };
}
