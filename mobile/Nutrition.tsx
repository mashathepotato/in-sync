import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { colors } from "./theme";
import { dayDiff, iso, shiftDate } from "./cycle";
import { estimateMeal, hasOpenAIKey, type FoodEstimate } from "./foodVision";

type FoodItem = FoodEstimate & { id: string; date: string; source: "photo" | "manual" };
type Targets = { kcal: number; protein: number; carbs: number; fat: number };
type NutritionData = { targets: Targets; items: FoodItem[] };

const storeKey = "in-sync-nutrition-v1";
const macros = [
  { key: "protein", name: "Protein", tint: "#8A3878" },
  { key: "carbs", name: "Carbs", tint: "#D984D1" },
  { key: "fat", name: "Fat", tint: "#B9779F" },
] as const;
const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const showDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

function sample(today: string): NutritionData {
  const make = (name: string, serving: string, kcal: number, protein: number, carbs: number, fat: number): FoodItem => ({ id: newId(), date: today, source: "manual", name, serving, kcal, protein, carbs, fat });
  return {
    targets: { kcal: 2000, protein: 100, carbs: 230, fat: 70 },
    items: [make("Greek yogurt with berries", "1 bowl", 210, 17, 24, 5), make("Oat flat white", "1 cup", 140, 3, 16, 7)],
  };
}

export function Nutrition({ cycleStarts }: { cycleStarts: string[] }) {
  const today = iso(new Date());
  const [data, setData] = useState<NutritionData | null>(null);
  const [date, setDate] = useState(today);
  const [error, setError] = useState("");
  const saveQueue = useRef(Promise.resolve());

  useEffect(() => {
    AsyncStorage.getItem(storeKey)
      .then((saved) => setData(saved ? JSON.parse(saved) as NutritionData : sample(today)))
      .catch(() => { setData(sample(today)); setError("Couldn’t load your food log."); });
  }, [today]);

  if (!data) return <ActivityIndicator color={colors.accent} />;

  function persist(next: NutritionData) {
    setData(next);
    saveQueue.current = saveQueue.current.then(() => AsyncStorage.setItem(storeKey, JSON.stringify(next))).catch(() => setError("Couldn’t save your food log."));
  }
  const addItems = (items: FoodEstimate[], source: FoodItem["source"]) =>
    persist({ ...data, items: [...data.items, ...items.map((item) => ({ ...item, id: newId(), date, source }))] });

  const dayItems = data.items.filter((item) => item.date === date);
  const totals = dayItems.reduce((sum, item) => ({ kcal: sum.kcal + item.kcal, protein: sum.protein + item.protein, carbs: sum.carbs + item.carbs, fat: sum.fat + item.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
  const { targets } = data;
  const remaining = targets.kcal - totals.kcal;
  const cycleStart = cycleStarts.findLast((start) => start <= date);

  return (
    <>
      <Text accessibilityRole="header" style={s.title}>Nutrition</Text>
      {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
      <View style={s.card}>
        <Text style={s.eyebrow}>{showDay(date)}</Text>
        <View style={s.dateRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous day" onPress={() => setDate(shiftDate(date, -1))} style={s.outline}><Text style={s.arrow}>‹</Text></Pressable>
          <Text style={[s.bold, s.flex, s.center]}>{date === today ? "Today" : date}{cycleStart ? ` · cycle day ${dayDiff(date, cycleStart) + 1}` : ""}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Next day" disabled={date >= today} onPress={() => setDate(shiftDate(date, 1))} style={[s.outline, date >= today && s.disabled]}><Text style={s.arrow}>›</Text></Pressable>
        </View>
        <View style={s.energyRow}>
          <View><Text style={s.big}>{totals.kcal.toLocaleString()}</Text><Text style={s.caption}>of {targets.kcal.toLocaleString()} kcal eaten</Text></View>
          <View style={s.right}><Text style={[s.bold, remaining < 0 && { color: colors.deep }]}>{Math.abs(remaining).toLocaleString()} kcal</Text><Text style={s.caption}>{remaining >= 0 ? "remaining" : "over target"}</Text></View>
        </View>
        <Bar value={totals.kcal} target={targets.kcal} tint={colors.pink} label="Calories" />
        {macros.map(({ key, name, tint }) => (
          <View key={key} style={s.macro}>
            <View style={s.between}><Text style={s.bold}>{name}</Text><Text style={s.caption}>{totals[key]} / {targets[key]} g</Text></View>
            <Bar value={totals[key]} target={targets[key]} tint={tint} label={name} />
          </View>
        ))}
      </View>

      <PhotoLogger onAdd={(items) => addItems(items, "photo")} />

      <View style={s.card}>
        <Text style={s.eyebrow}>Food diary</Text>
        {!dayItems.length && <Text style={s.body}>Nothing logged for this day yet.</Text>}
        {dayItems.map((item) => (
          <View key={item.id} style={s.diaryRow}>
            <View style={s.flex}>
              <Text style={s.bold}>{item.source === "photo" ? "📷 " : ""}{item.name}</Text>
              <Text style={s.caption}>{item.serving} · P {item.protein} g · C {item.carbs} g · F {item.fat} g</Text>
            </View>
            <Text style={s.bold}>{item.kcal}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.name}`} onPress={() => persist({ ...data, items: data.items.filter(({ id }) => id !== item.id) })} style={s.remove}><Text style={s.caption}>✕</Text></Pressable>
          </View>
        ))}
        <ManualAdd onAdd={(item) => addItems([item], "manual")} />
      </View>

      <TargetsCard targets={targets} onSave={(next) => persist({ ...data, targets: next })} />
    </>
  );
}

function Bar({ value, target, tint, label }: { value: number; target: number; tint: string; label: string }) {
  const pct = target ? Math.min(1, value / target) : 0;
  return (
    <View accessible accessibilityLabel={`${label}: ${Math.round((target ? value / target : 0) * 100)} percent of target`} style={s.track}>
      <View style={[s.fill, { width: `${pct * 100}%`, backgroundColor: tint }]} />
    </View>
  );
}

function PhotoLogger({ onAdd }: { onAdd: (items: FoodEstimate[]) => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<FoodEstimate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function pick(camera: boolean) {
    setMessage("");
    setEstimate(null);
    if (camera) {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) { setMessage("Allow camera access to snap a meal."); return; }
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], base64: true, quality: 0.4 };
    const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    const asset = result.canceled ? null : result.assets[0];
    if (!asset?.base64) return;
    setPhoto(asset.uri);
    setBusy(true);
    try {
      const items = await estimateMeal(asset.base64, asset.mimeType ?? "image/jpeg");
      setEstimate(items);
      if (!items.length) setMessage("No food spotted in that photo.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Something went wrong reading the photo.");
    } finally {
      setBusy(false);
    }
  }

  const total = estimate?.reduce((sum, item) => sum + item.kcal, 0) ?? 0;
  return (
    <View style={s.card}>
      <Text style={s.eyebrow}>Photo log</Text>
      <Text style={s.subtitle}>Snap your meal</Text>
      <Text style={s.body}>AI estimates the foods, portions, calories and macros. Check the numbers before adding.</Text>
      {!hasOpenAIKey() && <Text style={s.caption}>Add EXPO_PUBLIC_OPENAI_API_KEY to mobile/.env.local to turn this on.</Text>}
      <View style={s.buttonRow}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => pick(true)} style={[s.action, s.flex, busy && s.disabled]}><Text style={[s.bold, s.center]}>📷 Take photo</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => pick(false)} style={[s.outline, s.flex, busy && s.disabled]}><Text style={[s.bold, s.center]}>Choose photo</Text></Pressable>
      </View>
      {!!photo && <Image source={{ uri: photo }} style={s.photo} accessibilityLabel="Meal photo" />}
      {busy && <View style={s.buttonRow}><ActivityIndicator color={colors.accent} /><Text style={s.caption}>Reading your plate…</Text></View>}
      {!!message && <Text accessibilityRole="alert" style={s.caption}>{message}</Text>}
      {!!estimate?.length && (
        <View style={s.observation}>
          <Text style={s.bold}>Estimated · {total} kcal</Text>
          {estimate.map((item, index) => (
            <View key={index} style={s.between}>
              <Text style={[s.caption, s.flex]}>{item.name} ({item.serving})</Text>
              <Text style={s.caption}>{item.kcal} kcal</Text>
            </View>
          ))}
          <View style={s.buttonRow}>
            <Pressable accessibilityRole="button" onPress={() => { onAdd(estimate); setEstimate(null); setPhoto(null); setMessage("Added to your diary."); }} style={[s.action, s.flex]}><Text style={[s.bold, s.center]}>Add to diary</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => { setEstimate(null); setPhoto(null); }} style={[s.outline, s.flex]}><Text style={[s.bold, s.center]}>Discard</Text></Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

function ManualAdd({ onAdd }: { onAdd: (item: FoodEstimate) => void }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", kcal: "", protein: "", carbs: "", fat: "" });
  const num = (value: string) => Math.max(0, Math.round(Number(value) || 0));
  const valid = !!form.name.trim() && num(form.kcal) > 0;
  if (!open) return <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={s.textButton}><Text style={s.link}>+ Add food manually</Text></Pressable>;
  return (
    <View style={s.manual}>
      <TextInput accessibilityLabel="Food name" style={s.input} placeholder="Food name" placeholderTextColor={colors.muted} value={form.name} onChangeText={(name) => setForm({ ...form, name })} />
      <View style={s.buttonRow}>
        {(["kcal", "protein", "carbs", "fat"] as const).map((key) => (
          <TextInput key={key} accessibilityLabel={key} style={[s.input, s.flex]} keyboardType="numeric" placeholder={key === "kcal" ? "kcal" : `${key[0].toUpperCase()} g`} placeholderTextColor={colors.muted} value={form[key]} onChangeText={(value) => setForm({ ...form, [key]: value })} />
        ))}
      </View>
      <View style={s.buttonRow}>
        <Pressable accessibilityRole="button" disabled={!valid} onPress={() => { onAdd({ name: form.name.trim(), serving: "1 serving", kcal: num(form.kcal), protein: num(form.protein), carbs: num(form.carbs), fat: num(form.fat) }); setForm({ name: "", kcal: "", protein: "", carbs: "", fat: "" }); setOpen(false); }} style={[s.action, s.flex, !valid && s.disabled]}><Text style={[s.bold, s.center]}>Add</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={[s.outline, s.flex]}><Text style={[s.bold, s.center]}>Cancel</Text></Pressable>
      </View>
    </View>
  );
}

function TargetsCard({ targets, onSave }: { targets: Targets; onSave: (targets: Targets) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => Object.fromEntries(Object.entries(targets).map(([key, value]) => [key, String(value)])) as Record<keyof Targets, string>);
  const fields = [["kcal", "Calories (kcal)"], ["protein", "Protein (g)"], ["carbs", "Carbs (g)"], ["fat", "Fat (g)"]] as const;
  return (
    <View style={s.card}>
      <View style={s.between}>
        <Text style={s.eyebrow}>Daily targets</Text>
        <Pressable accessibilityRole="button" onPress={() => {
          if (editing) onSave(Object.fromEntries(fields.map(([key]) => [key, Math.max(1, Math.round(Number(draft[key]) || targets[key]))])) as Targets);
          setEditing(!editing);
        }} style={s.textButton}><Text style={s.link}>{editing ? "Save" : "Edit"}</Text></Pressable>
      </View>
      {fields.map(([key, label]) => (
        <View key={key} style={s.between}>
          <Text style={s.body}>{label}</Text>
          {editing
            ? <TextInput accessibilityLabel={label} style={[s.input, s.targetInput]} keyboardType="numeric" value={draft[key]} onChangeText={(value) => setDraft({ ...draft, [key]: value })} />
            : <Text style={s.bold}>{targets[key]}</Text>}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: "Display", fontSize: 34, letterSpacing: -0.7, color: colors.ink },
  subtitle: { fontFamily: "Display", fontSize: 24, color: colors.ink },
  card: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1, borderRadius: 21, padding: 16, gap: 8 },
  eyebrow: { fontFamily: "Bold", textTransform: "uppercase", fontSize: 12, letterSpacing: 1.3, color: colors.accent },
  body: { fontFamily: "Body", fontSize: 16, color: colors.muted },
  bold: { fontFamily: "Bold", fontSize: 15, color: colors.ink },
  caption: { fontFamily: "Body", fontSize: 13, color: colors.muted },
  error: { padding: 10, color: colors.deep, fontFamily: "Bold", textAlign: "center" },
  big: { fontFamily: "Display", fontSize: 40, letterSpacing: -0.8, color: colors.ink },
  flex: { flex: 1 },
  center: { textAlign: "center" },
  right: { alignItems: "flex-end" },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 6, marginVertical: 4 },
  energyRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  outline: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", borderColor: colors.line, borderWidth: 1, borderRadius: 10, paddingHorizontal: 8 },
  arrow: { color: colors.ink, fontSize: 25, lineHeight: 31 },
  disabled: { opacity: 0.48 },
  action: { minHeight: 44, borderRadius: 11, justifyContent: "center", paddingHorizontal: 14, backgroundColor: colors.pink },
  track: { height: 12, borderRadius: 6, backgroundColor: colors.pale, overflow: "hidden", borderWidth: 1, borderColor: colors.line },
  fill: { height: "100%", borderRadius: 6 },
  macro: { gap: 4, marginTop: 2 },
  buttonRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  photo: { width: "100%", height: 190, borderRadius: 14, backgroundColor: colors.pale },
  observation: { backgroundColor: colors.background, borderWidth: 1, borderRadius: 13, borderColor: colors.line, padding: 12, gap: 6 },
  diaryRow: { flexDirection: "row", alignItems: "center", gap: 8, borderTopWidth: 1, borderColor: colors.line, paddingVertical: 8, minHeight: 44 },
  remove: { minWidth: 32, minHeight: 44, alignItems: "center", justifyContent: "center" },
  textButton: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  link: { textDecorationLine: "underline", fontFamily: "Bold", fontSize: 15, color: colors.deep },
  manual: { gap: 8, borderTopWidth: 1, borderColor: colors.line, paddingTop: 10 },
  input: { minHeight: 44, padding: 10, fontSize: 16, color: colors.ink, fontFamily: "Body", borderWidth: 1, borderRadius: 10, borderColor: colors.line, backgroundColor: "#FFFFFF", minWidth: 0 },
  targetInput: { width: 90, textAlign: "right" },
});
