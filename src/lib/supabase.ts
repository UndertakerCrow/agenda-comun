import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

const missingCredentials = !url || !publishableKey || url.includes('tu-proyecto') || publishableKey.includes('reemplazar')
export const isSupabaseConfigured = Boolean(url && publishableKey && !missingCredentials)
export const supabase = url && publishableKey && !missingCredentials ? createClient(url, publishableKey) : null
