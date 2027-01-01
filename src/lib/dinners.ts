import { supabase } from './supabase';

export type Course = { name: string; detail?: string };

export type Dinner = {
  id: string;
  host_id: string | null;
  host_name: string;
  host_bio: string | null;
  host_avatar_url: string | null;
  title: string;
  cuisine: string;
  city: string;
  neighborhood: string;
  description: string | null;
  price_cents: number;
  seats_total: number;
  seats_booked: number;
  starts_at: string;
  ends_at: string | null;
  drinks: string;
  includes: string[];
  courses: Course[];
  images: string[];
  rating: number | null;
  published: boolean;
};

export type Booking = {
  id: string;
  dinner_id: string;
  guest_id: string;
  guest_name: string | null;
  seats: number;
  note: string | null;
  status: string;
  created_at: string;
  dinners?: Dinner;
};

export type Message = {
  id: string;
  dinner_id: string;
  guest_id: string;
  sender_id: string;
  sender_name: string | null;
  body: string;
  created_at: string;
};

const DINNER_COLUMNS =
  'id, host_id, host_name, host_bio, host_avatar_url, title, cuisine, city, neighborhood, description, price_cents, seats_total, seats_booked, starts_at, ends_at, drinks, includes, courses, images, rating, published';

function normalize(row: Record<string, unknown>): Dinner {
  const courses = row['courses'];
  return {
    ...(row as unknown as Dinner),
    courses: Array.isArray(courses) ? (courses as Course[]) : [],
    includes: (row['includes'] as string[]) ?? [],
    images: (row['images'] as string[]) ?? [],
  };
}

export async function listDinners(): Promise<Dinner[]> {
  const { data, error } = await supabase
    .from('dinners')
    .select(DINNER_COLUMNS)
    .eq('published', true)
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalize(row as Record<string, unknown>));
}

export async function getDinner(id: string): Promise<Dinner | null> {
  const { data, error } = await supabase
    .from('dinners')
    .select(DINNER_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data ? normalize(data as Record<string, unknown>) : null;
}

export async function listMyDinners(hostId: string): Promise<Dinner[]> {
  const { data, error } = await supabase
    .from('dinners')
    .select(DINNER_COLUMNS)
    .eq('host_id', hostId)
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => normalize(row as Record<string, unknown>));
}

export function seatsLeft(dinner: Pick<Dinner, 'seats_total' | 'seats_booked'>) {
  return Math.max(0, dinner.seats_total - dinner.seats_booked);
}

export function formatPrice(pence: number) {
  return `£${Math.round(pence / 100)}`;
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-GB', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const DRINK_LABELS: Record<string, string> = {
  wine_included: 'Wine pairing included',
  byob: 'BYOB welcome',
  none: 'No alcohol served',
};

export const PRICE_BANDS = [
  { id: 'under25', label: 'Under £25', test: (c: number) => c < 2500 },
  { id: '25to45', label: '£25 - £45', test: (c: number) => c >= 2500 && c <= 4500 },
  { id: 'over45', label: 'Over £45', test: (c: number) => c > 4500 },
];