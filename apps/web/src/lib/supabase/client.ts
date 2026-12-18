import {createClient} from "@supabase/supabase-js";
export function createSupabaseBrowserClient(){const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;if(!url||!key)throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");return createClient(url,key)}
