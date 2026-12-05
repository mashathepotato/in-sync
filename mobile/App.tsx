import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { DMSans_400Regular } from "@expo-google-fonts/dm-sans/400Regular";
import { DMSans_700Bold } from "@expo-google-fonts/dm-sans/700Bold";
import { Fraunces_600SemiBold } from "@expo-google-fonts/fraunces/600SemiBold";
import AsyncStorage from "@react-native-async-storage/async-storage";
import DateTimePicker from "@react-native-community/datetimepicker";
import { createSample, dayDiff, iso, shiftDate, type CustomTracker, type Entry, type MetricKey, type TrackerData } from "./cycle";

import { colors } from "./theme";
import { Nutrition } from "./Nutrition";
const metrics = [
  { key: "mood", name: "Mood", icon: "☀", low: "rough", high: "great" },
  { key: "energy", name: "Energy", icon: "↗", low: "empty", high: "charged" },
  { key: "productivity", name: "Productivity", icon: "✓", low: "stuck", high: "flowing" },
  { key: "social", name: "Social", icon: "♡", low: "need space", high: "connected" },
] as const;
const tabs = ["Today", "Patterns", "History", "Food"] as const;
type Tab = (typeof tabs)[number];
const ratings = [1, 2, 3, 4, 5];
const storeKey = "in-sync-sample-native-v1";
const atNoon = (date: string) => new Date(`${date}T12:00:00`);
const showDate = (date: string, long = false) => atNoon(date).toLocaleDateString("en-GB", long ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "short", year: "numeric" });

export default function App() {
  const [loaded, fontError] = useFonts({ Body: DMSans_400Regular, Bold: DMSans_700Bold, Display: Fraunces_600SemiBold });
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.safe}>
        {loaded || fontError ? <Tracker /> : <ActivityIndicator style={styles.loading} color={colors.accent} />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Tracker() {
  const today = iso(new Date());
  const [data, setData] = useState<TrackerData | null>(null);
  const [tab, setTab] = useState<Tab>("Today");
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  const saveQueue = useRef(Promise.resolve());

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storeKey).then((saved) => {
      if (active) {
        const parsed = saved ? JSON.parse(saved) as TrackerData : createSample(today);
        setData({ ...parsed, customTrackers: Array.isArray(parsed.customTrackers) ? parsed.customTrackers : [], entries: parsed.entries.map((entry) => ({ ...entry, customRatings: entry.customRatings ?? {} })) });
      }
    }).catch(() => {
      if (active) {
        setData(createSample(today));
        setError("Couldn’t load saved check-ins.");
      }
    });
    return () => { active = false; };
  }, [today]);

  if (!data) return <ActivityIndicator style={styles.loading} color={colors.accent} />;

  const first = data.cycles[0].startDate;
  const current = data.cycles.at(-1)!.startDate;
  const cycleStart = data.cycles.findLast((cycle) => cycle.startDate <= date)!.startDate;
  const cycleDay = dayDiff(date, cycleStart) + 1;

  function persist(next: TrackerData) {
    setData(next);
    setError("");
    const write = saveQueue.current.then(() => AsyncStorage.setItem(storeKey, JSON.stringify(next)));
    saveQueue.current = write.catch(() => {
      setError("Couldn’t save to this iPhone. Your edits are open for now.");
    });
    return write.then(() => true, () => false);
  }

  function startPeriod() {
    if (!data) return;
    const periodDate = tab === "Today" ? date : today;
    const snapshot = data;
    Alert.alert("Start a new cycle?", `${showDate(periodDate)} will become cycle day 1.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Start cycle", onPress: () => {
        const dates = [...new Set([...snapshot.cycles.map((cycle) => cycle.startDate), periodDate])].sort();
        persist({
          ...snapshot,
          cycles: dates.map((startDate) => ({ startDate })),
          entries: snapshot.entries.map((entry) => {
            const start = dates.findLast((day) => day <= entry.entryDate) ?? entry.cycleStart;
            return { ...entry, cycleStart: start, cycleDay: dayDiff(entry.entryDate, start) + 1 };
          }),
        });
        setDate(periodDate);
        setTab("Today");
      } },
    ]);
  }

  return (
    <>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="In Sync, Today" onPress={() => { setTab("Today"); setDate(today); }} style={styles.brand}>
          <Text style={styles.brandMark}>I</Text><Text style={styles.brandText}>In Sync</Text>
        </Pressable>
        <View style={styles.nav} accessibilityLabel="Main navigation">
          {tabs.map((name) => <Pressable key={name} accessibilityRole="tab" accessibilityState={{ selected: tab === name }} onPress={() => setTab(name)} style={[styles.navButton, tab === name && styles.selected]}><Text style={styles.navLabel}>{name}</Text></Pressable>)}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Period started" onPress={startPeriod} style={[styles.navButton, styles.selected, styles.add]}><Text style={styles.addText}>+</Text></Pressable>
      </View>
      <View style={styles.banner}><Text style={styles.bannerText}><Text style={styles.bold}>Sample data</Text>  Fictional cycle and check-ins</Text></View>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <ScrollView key={tab} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {tab === "Today" && <Today key={date} date={date} today={today} first={first} cycleStart={cycleStart} cycleDay={cycleDay} entry={data.entries.find((item) => item.entryDate === date)} trackers={data.customTrackers ?? []} onAddTracker={(tracker) => persist({ ...data, customTrackers: [...(data.customTrackers ?? []), tracker] })} setDate={setDate} onSave={(entry) => persist({ ...data, entries: [...data.entries.filter((item) => item.entryDate !== date), entry] })} />}
        {tab === "Patterns" && <Patterns entries={data.entries} current={current} trackers={data.customTrackers ?? []} />}
        {tab === "Food" && <Nutrition cycleStarts={data.cycles.map((cycle) => cycle.startDate)} />}
        {tab === "History" && <History data={data} onSelect={(entry) => { setDate(entry.entryDate); setTab("Today"); }} />}
      </ScrollView>
    </>
  );
}

type TodayProps = { date: string; today: string; first: string; cycleStart: string; cycleDay: number; entry?: Entry; trackers: CustomTracker[]; onAddTracker: (tracker: CustomTracker) => Promise<boolean>; setDate: (date: string) => void; onSave: (entry: Entry) => Promise<boolean> };

function Today({ date, today, first, cycleStart, cycleDay, entry, trackers, onAddTracker, setDate, onSave }: TodayProps) {
  const [draft, setDraft] = useState<Partial<Record<MetricKey, number>>>(() => Object.fromEntries(metrics.flatMap(({ key }) => entry?.[key] === undefined ? [] : [[key, entry[key]]])));
  const [customDraft, setCustomDraft] = useState<Record<string, number>>(() => entry?.customRatings ?? {});
  const [newTracker, setNewTracker] = useState("");
  const [trackerMessage, setTrackerMessage] = useState("");
  const [addingTracker, setAddingTracker] = useState(false);
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const rated = Object.keys(draft).length + trackers.filter(({ id }) => customDraft[id] !== undefined).length;
  const canAddTracker = !!newTracker.trim() && !addingTracker;
  return (
    <>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>{showDate(date, true)}</Text>
        <Text accessibilityRole="header" style={styles.title}>{date === today ? "How are you today?" : "Daily check-in"}</Text>
        <Text style={styles.body}>Cycle day {cycleDay}. Tap the number that feels closest.</Text>
        <View style={styles.dateRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous day" disabled={date <= first} onPress={() => setDate(shiftDate(date, -1))} style={[styles.outline, date <= first && styles.disabled]}><Text style={styles.arrow}>‹</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`Entry date, ${showDate(date)}`} accessibilityState={{ expanded: showPicker }} onPress={() => setShowPicker(!showPicker)} style={[styles.outline, styles.dateButton]}><Text style={styles.bold}>{showDate(date)}</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Next day" disabled={date >= today} onPress={() => setDate(shiftDate(date, 1))} style={[styles.outline, date >= today && styles.disabled]}><Text style={styles.arrow}>›</Text></Pressable>
        </View>
        {showPicker && <DateTimePicker accessibilityLabel="Choose entry date" value={atNoon(date)} minimumDate={atNoon(first)} maximumDate={atNoon(today)} mode="date" display={Platform.OS === "ios" ? "spinner" : "default"} themeVariant="light" onChange={(_, selected) => {
          if (Platform.OS !== "ios") setShowPicker(false);
          if (selected) setDate(iso(selected));
        }} />}
        {metrics.map(({ key, name, low, high, icon }) => (
          <View style={styles.metric} key={key}>
            <View style={styles.metricHeading}><Text style={styles.metricIcon}>{icon}</Text><Text style={[styles.bold, styles.metricName]}>{name}</Text></View>
            <View style={styles.scale}>
              {ratings.map((rating) => <Pressable key={rating} accessibilityRole="button" accessibilityLabel={`${name} ${rating} out of 5`} accessibilityState={{ selected: draft[key] === rating }} onPress={() => { setDraft({ ...draft, [key]: rating }); setSaved(false); }} style={[styles.outline, styles.rating, draft[key] === rating && styles.selected]}><Text style={styles.bold}>{rating}</Text></Pressable>)}
            </View>
            <View style={styles.between}><Text style={styles.caption}>{low}</Text><Text style={styles.caption}>{high}</Text></View>
          </View>
        ))}
        {trackers.map(({ id, name }) => <View style={styles.metric} key={id}>
          <View style={styles.metricHeading}><Text style={styles.metricIcon}>✦</Text><Text style={[styles.bold, styles.metricName]}>{name}</Text></View>
          <View style={styles.scale}>{ratings.map((rating) => <Pressable key={rating} accessibilityRole="button" accessibilityLabel={`${name} ${rating} out of 5`} accessibilityState={{ selected: customDraft[id] === rating }} onPress={() => { setCustomDraft({ ...customDraft, [id]: rating }); setSaved(false); }} style={[styles.outline, styles.rating, customDraft[id] === rating && styles.selected]}><Text style={styles.bold}>{rating}</Text></Pressable>)}</View>
          <View style={styles.between}><Text style={styles.caption}>low</Text><Text style={styles.caption}>high</Text></View>
        </View>)}
        <View style={styles.trackerAdder}>
          <Text style={styles.bold}>Your trackers</Text>
          <Text style={styles.caption}>Add a personal signal and rate it from 1 to 5.</Text>
          <View style={styles.addTrackerRow}><TextInput accessibilityLabel="New tracker name" editable={!addingTracker} style={[styles.input, styles.trackerInput]} value={newTracker} maxLength={32} placeholder="e.g. Headache" placeholderTextColor={colors.muted} onChangeText={(value) => { setNewTracker(value); setTrackerMessage(""); }} /><Pressable accessibilityRole="button" disabled={!canAddTracker} style={[styles.action, !canAddTracker && styles.disabled]} onPress={async () => {
            const name = newTracker.trim();
            if (!canAddTracker) return;
            const normalizedName = name.toLowerCase();
            const exists = [...metrics.map((metric) => metric.name), ...trackers.map((tracker) => tracker.name)].some((item) => item.toLowerCase() === normalizedName);
            if (exists) { setTrackerMessage("Choose a name that is not already in use."); return; }
            setAddingTracker(true);
            const added = await onAddTracker({ id: `custom-${normalizedName}`, name });
            setNewTracker("");
            if (added) setTrackerMessage("Tracker added.");
            setAddingTracker(false);
          }}><Text style={styles.bold}>Add</Text></Pressable></View>
          {!!trackerMessage && <Text accessibilityRole="alert" style={styles.caption}>{trackerMessage}</Text>}
        </View>
        <Text style={styles.bold}>A note for future you <Text style={styles.caption}>optional</Text></Text>
        <TextInput accessibilityLabel="Optional check-in note" style={styles.input} value={notes} multiline placeholder="Anything worth remembering about today?" placeholderTextColor={colors.muted} onChangeText={(value) => { setNotes(value); setSaved(false); }} />
        <View style={[styles.between, styles.saveRow]}><Text style={styles.caption}>{rated}/{metrics.length + trackers.length} signals rated</Text><Pressable accessibilityRole="button" disabled={!rated || saved || saving} onPress={async () => {
          setSaving(true);
          setSaved(await onSave({ entryDate: date, cycleStart, cycleDay, notes, ...draft, customRatings: customDraft }));
          setSaving(false);
        }} style={[styles.action, !rated && styles.disabled]}><Text style={styles.bold}>{saving ? "Saving…" : saved ? "Saved" : entry ? "Update this day" : date === today ? "Save today" : "Save this day"}</Text></Pressable></View>
      </View>
      <View style={styles.card}><Text style={styles.eyebrow}>Cycle day</Text><Text style={styles.title}>{cycleDay}</Text><Text style={styles.body}>Started {showDate(cycleStart)}</Text></View>
    </>
  );
}

function Patterns({ entries, current, trackers }: { entries: Entry[]; current: string; trackers: CustomTracker[] }) {
  const [showEvidence, setShowEvidence] = useState(false);
  const logged = entries.filter((entry): entry is Entry & { energy: number } => entry.cycleStart === current && entry.energy !== undefined).sort((a, b) => a.cycleDay - b.cycleDay);
  const end = logged.at(-1)?.cycleDay ?? 0;
  const early = logged.filter((entry) => entry.cycleDay <= 5);
  const later = logged.filter((entry) => entry.cycleDay > 5);
  const average = (group: typeof logged) => (group.reduce((sum, entry) => sum + entry.energy, 0) / group.length).toFixed(1);
  const signals = [
    ...metrics.map(({ key, name }) => ({ id: key, name, rating: (entry: Entry) => entry[key] })),
    ...trackers.map(({ id, name }) => ({ id, name, rating: (entry: Entry) => entry.customRatings?.[id] })),
  ];
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>Patterns</Text>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>Current cycle</Text>
        <Text accessibilityRole="header" style={styles.subtitle}>Energy over time</Text>
        <Text style={styles.body}>{logged.length ? "Daily energy ratings on a 1–5 scale." : "Save an energy check-in to see it on the chart."}</Text>
        {!!logged.length && <>
          <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1 }}>
            {Array.from({ length: end }, (_, index) => {
              const day = index + 1;
              const energy = logged.find((entry) => entry.cycleDay === day)?.energy;
              return <View key={day} accessible accessibilityLabel={`Cycle day ${day}, ${energy ? `energy ${energy} out of 5` : "no energy rating"}`} style={styles.chartColumn}><View style={styles.chartTrack}>{energy !== undefined && <View style={[styles.bar, { height: energy * 21 }]} />}</View><Text style={styles.caption}>{day}</Text></View>;
            })}
          </ScrollView>
          <Text style={[styles.caption, styles.center]}>Cycle day</Text>
        </>}
        {!!early.length && !!later.length && <View style={styles.observation}>
          <Text style={styles.subtitle}>What stands out</Text>
          <Text style={styles.body}>Energy averaged <Text style={styles.bold}>{average(early)}/5</Text> on cycle days 1–5 and <Text style={styles.bold}>{average(later)}/5</Text> on days 6–{end}.</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showEvidence }} onPress={() => setShowEvidence(!showEvidence)} style={styles.textButton}><Text style={styles.link}>{showEvidence ? "Hide entries" : "Show me why"}</Text></Pressable>
          {showEvidence && logged.map((entry) => <View key={entry.entryDate} style={styles.evidence}><Text style={styles.bold}>Day {entry.cycleDay}</Text><Text style={styles.caption}>{entry.energy}/5 energy</Text></View>)}
        </View>}
      </View>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>Average signal by cycle day</Text>
        <Text accessibilityRole="header" style={styles.subtitle}>Your monthly rhythm</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View>
            <View style={styles.heatRow}><Text style={styles.heatLabel}>Signal</Text>{Array.from({ length: 28 }, (_, index) => <Text key={index} style={[styles.caption, styles.heatCell, styles.center]}>{index + 1}</Text>)}</View>
            {signals.map(({ id, name, rating }) => <View key={id} style={styles.heatRow}><Text numberOfLines={1} style={styles.heatLabel}>{name}</Text>{Array.from({ length: 28 }, (_, index) => {
              const days = entries.filter((entry) => entry.cycleDay === index + 1);
              const values = days.map(rating).filter((value) => value !== undefined);
              const value = values.length ? values.reduce((sum, ratingValue) => sum + ratingValue, 0) / values.length : 0;
              return <View key={index} accessible accessibilityLabel={`${name}, day ${index + 1}: ${value ? value.toFixed(1) : "no rating"}`} style={[styles.heatCell, styles.heatSquare, { opacity: value ? 0.15 + value * 0.17 : 0.07 }]} />;
            })}</View>)}
          </View>
        </ScrollView>
      </View>
    </>
  );
}

function History({ data, onSelect }: { data: TrackerData; onSelect: (entry: Entry) => void }) {
  const current = data.cycles.at(-1)!.startDate;
  const [expanded, setExpanded] = useState<string | null>(current);
  return (
    <>
      <Text accessibilityRole="header" style={styles.title}>Cycle history</Text>
      <Text style={styles.body}>Your recent check-ins by cycle day.</Text>
      {[...data.cycles].reverse().map(({ startDate }) => {
        const entries = data.entries.filter((entry) => entry.cycleStart === startDate).sort((a, b) => b.cycleDay - a.cycleDay);
        return <View key={startDate} style={styles.card}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expanded === startDate }} onPress={() => setExpanded(expanded === startDate ? null : startDate)} style={styles.historyHeading}>
            <Text style={styles.eyebrow}>{startDate === current ? "Current cycle" : "Completed cycle"}</Text><Text style={styles.subtitle}>{showDate(startDate)}</Text><Text style={styles.caption}>{entries.length} check-ins</Text>
          </Pressable>
          {expanded === startDate && entries.map((entry) => <Pressable key={entry.entryDate} accessibilityRole="button" onPress={() => onSelect(entry)} style={styles.evidence}><Text style={styles.bold}>Day {entry.cycleDay} · {showDate(entry.entryDate)}</Text><View style={styles.historyMetrics}>{metrics.map(({ key, name }) => <Text key={key} style={styles.caption}>{name} {entry[key] ?? "–"}</Text>)}{(data.customTrackers ?? []).map(({ id, name }) => <Text key={id} style={styles.caption}>{name} {entry.customRatings?.[id] ?? "–"}</Text>)}</View></Pressable>)}
        </View>;
      })}
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1 },
  header: { minHeight: 59, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 4, paddingHorizontal: 10, backgroundColor: colors.paper, borderBottomWidth: 1, borderColor: colors.line },
  brand: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44 },
  brandMark: { fontFamily: "Display", fontSize: 16, width: 24, height: 24, lineHeight: 24, borderRadius: 12, textAlign: "center", overflow: "hidden", backgroundColor: colors.pink, color: colors.ink },
  brandText: { fontFamily: "Display", fontSize: 17, color: colors.ink },
  nav: { flexDirection: "row", alignItems: "center", gap: 1 },
  navButton: { minHeight: 44, borderRadius: 10, justifyContent: "center", alignItems: "center", paddingHorizontal: 6 },
  navLabel: { fontFamily: "Bold", fontSize: 13, color: colors.ink },
  selected: { backgroundColor: colors.pink },
  add: { width: 44 },
  addText: { fontFamily: "Bold", fontSize: 26, color: colors.ink },
  banner: { backgroundColor: colors.pale, paddingVertical: 7, paddingHorizontal: 12 },
  bannerText: { textAlign: "center", fontFamily: "Body", fontSize: 13, color: colors.muted },
  error: { padding: 10, color: colors.deep, fontFamily: "Bold", textAlign: "center" },
  content: { padding: 12, paddingTop: 17, paddingBottom: 24, gap: 14 },
  card: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1, borderRadius: 21, padding: 16, gap: 8 },
  title: { fontFamily: "Display", fontSize: 34, letterSpacing: -0.7, color: colors.ink },
  subtitle: { fontFamily: "Display", fontSize: 24, color: colors.ink },
  eyebrow: { fontFamily: "Bold", textTransform: "uppercase", fontSize: 12, letterSpacing: 1.3, color: colors.accent },
  body: { fontFamily: "Body", fontSize: 16, color: colors.muted },
  bold: { fontFamily: "Bold", fontSize: 15, color: colors.ink },
  caption: { fontFamily: "Body", fontSize: 13, color: colors.muted },
  dateRow: { flexDirection: "row", gap: 6, marginVertical: 4 },
  outline: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", borderColor: colors.line, borderWidth: 1, borderRadius: 10 },
  arrow: { color: colors.ink, fontSize: 25, lineHeight: 31 },
  dateButton: { paddingHorizontal: 12 },
  disabled: { opacity: 0.48 },
  metric: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 9, gap: 5 },
  metricHeading: { flexDirection: "row", alignItems: "center", gap: 7 },
  metricIcon: { width: 28, height: 28, lineHeight: 28, textAlign: "center", color: colors.accent, backgroundColor: colors.pale, borderRadius: 14, overflow: "hidden", fontSize: 16 },
  metricName: { fontSize: 16 },
  scale: { flexDirection: "row", gap: 6 },
  rating: { flex: 1, minWidth: 0 },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  input: { minHeight: 66, padding: 10, fontSize: 16, color: colors.ink, fontFamily: "Body", borderWidth: 1, borderRadius: 10, borderColor: colors.line, backgroundColor: "#FFFFFF", textAlignVertical: "top" },
  saveRow: { gap: 8, marginTop: 4 },
  action: { minHeight: 44, borderRadius: 11, justifyContent: "center", paddingHorizontal: 14, backgroundColor: colors.pink },
  chartColumn: { minWidth: 25, flex: 1, alignItems: "center" },
  chartTrack: { width: "100%", height: 114, borderBottomWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "flex-end", marginBottom: 4 },
  bar: { backgroundColor: colors.pink, width: 11, borderColor: "#D984D1", borderWidth: 1, borderTopLeftRadius: 3, borderTopRightRadius: 3, borderBottomWidth: 0 },
  center: { textAlign: "center" },
  observation: { backgroundColor: colors.background, borderWidth: 1, borderRadius: 13, borderColor: colors.line, padding: 12, gap: 5, marginTop: 6 },
  trackerAdder: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 11, gap: 6 },
  addTrackerRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  trackerInput: { flex: 1, minHeight: 44 },
  textButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { textDecorationLine: "underline", fontFamily: "Bold", fontSize: 15, color: colors.deep },
  evidence: { minHeight: 44, justifyContent: "center", gap: 3, borderTopWidth: 1, borderColor: colors.line, paddingVertical: 8 },
  heatRow: { flexDirection: "row", alignItems: "center", gap: 4, paddingBottom: 4 },
  heatLabel: { width: 82, fontFamily: "Bold", fontSize: 12, color: colors.ink },
  heatCell: { width: 20 },
  heatSquare: { height: 17, borderRadius: 3, backgroundColor: colors.accent },
  historyHeading: { gap: 3 },
  historyMetrics: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
