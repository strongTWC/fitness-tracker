// START / FINISH frames for each exercise in the Gym Guide.
// Source: fitcheck_asset_manifest.csv (active mapping, 26 keys, 52 frames). Files are WebP copies
// in src/assets/guide/exercises/<category>/. Every image is a DRAFT VISUAL CANDIDATE: a qualified
// trainer must check form before these are presented as instruction.

type ExerciseFrames = {
  key: string
  category: string
  startLabel: string
  finishLabel: string
}

// Keyed by the exercise name as shown in Guide.tsx, without the sets/reps suffix.
const EXERCISES: Record<string, ExerciseFrames> = {
  'Incline Dumbbell Press': { key: 'incline-dumbbell-press', category: 'chest', startLabel: 'START', finishLabel: 'FINISH' },
  'Incline Push-up': { key: 'incline-push-up', category: 'chest', startLabel: 'START', finishLabel: 'FINISH' },
  'Decline Push-up': { key: 'decline-push-up', category: 'chest', startLabel: 'START', finishLabel: 'FINISH' },
  'Chest Dip': { key: 'chest-dip', category: 'chest', startLabel: 'START', finishLabel: 'FINISH' },
  'Dumbbell Shoulder Press': { key: 'dumbbell-shoulder-press', category: 'shoulders', startLabel: 'START', finishLabel: 'FINISH' },
  'Lateral Raise': { key: 'lateral-raise', category: 'shoulders', startLabel: 'START', finishLabel: 'FINISH' },
  'Face Pull': { key: 'face-pull', category: 'shoulders', startLabel: 'START', finishLabel: 'FINISH' },
  'Reverse Fly': { key: 'reverse-fly', category: 'shoulders', startLabel: 'START', finishLabel: 'FINISH' },
  'Lat Pulldown': { key: 'lat-pulldown', category: 'back', startLabel: 'START', finishLabel: 'FINISH' },
  'Seated Cable Row': { key: 'seated-cable-row', category: 'back', startLabel: 'START', finishLabel: 'FINISH' },
  'Bird Dog': { key: 'bird-dog', category: 'back', startLabel: 'START', finishLabel: 'FINISH' },
  'Hip Hinge Drill': { key: 'hip-hinge-drill', category: 'back', startLabel: 'START', finishLabel: 'FINISH' },
  'Dumbbell Bicep Curl': { key: 'dumbbell-bicep-curl', category: 'arms', startLabel: 'START', finishLabel: 'FINISH' },
  'Hammer Curl': { key: 'hammer-curl', category: 'arms', startLabel: 'START', finishLabel: 'FINISH' },
  'Cable Tricep Pushdown': { key: 'cable-tricep-pushdown', category: 'arms', startLabel: 'START', finishLabel: 'FINISH' },
  'Overhead Tricep Extension': { key: 'overhead-tricep-extension', category: 'arms', startLabel: 'START', finishLabel: 'FINISH' },
  'Goblet Squat': { key: 'goblet-squat', category: 'legs', startLabel: 'START', finishLabel: 'FINISH' },
  'Glute Bridge': { key: 'glute-bridge', category: 'legs', startLabel: 'START', finishLabel: 'FINISH' },
  'Romanian Deadlift': { key: 'romanian-deadlift', category: 'legs', startLabel: 'START', finishLabel: 'FINISH' },
  'Standing Calf Raise': { key: 'standing-calf-raise', category: 'legs', startLabel: 'START', finishLabel: 'FINISH' },
  'Dead Bug': { key: 'dead-bug', category: 'abs', startLabel: 'START', finishLabel: 'FINISH' },
  Plank: { key: 'plank', category: 'abs', startLabel: 'SETUP', finishLabel: 'HOLD' },
  'Treadmill / Bike Steady State': { key: 'steady-state-cardio', category: 'cardio', startLabel: 'READY', finishLabel: 'STEADY PACE' },
  'Interval Session': { key: 'interval-session', category: 'cardio', startLabel: 'RECOVERY', finishLabel: 'WORKING PHASE' },
  'Sun Salutation Flow': { key: 'sun-salutation-flow', category: 'class', startLabel: 'BEGIN', finishLabel: 'FORWARD FOLD' },
  'Mobility & Stretch': { key: 'mobility-stretch', category: 'class', startLabel: 'SETUP', finishLabel: 'GENTLE STRETCH' },
}

const frameUrls = import.meta.glob('../assets/guide/exercises/*/*.webp', {
  eager: true,
  import: 'default',
}) as Record<string, string>

export type ExerciseImages = {
  start: string
  finish: string
  startLabel: string
  finishLabel: string
}

// Returns null when there is no mapping or a frame is missing, so the UI shows the placeholder
// instead of a broken image.
export function getExerciseImages(exerciseName: string): ExerciseImages | null {
  const base = exerciseName.split(' — ')[0].trim()
  const entry = EXERCISES[base]
  if (!entry) return null
  const start = frameUrls[`../assets/guide/exercises/${entry.category}/${entry.key}-start.webp`]
  const finish = frameUrls[`../assets/guide/exercises/${entry.category}/${entry.key}-finish.webp`]
  if (!start || !finish) return null
  return { start, finish, startLabel: entry.startLabel, finishLabel: entry.finishLabel }
}

export const EXERCISE_COUNT = Object.keys(EXERCISES).length
