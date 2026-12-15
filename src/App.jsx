import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

function App() {
  const [user, setUser] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    async function signIn() {
      // Reuse the guest session if this browser already has one
      const { data: { session } } = await supabase.auth.getSession()
      if (session) {
        setUser(session.user)
        return
      }
      // Otherwise create a new anonymous guest account
      const { data, error } = await supabase.auth.signInAnonymously()
      if (error) setError(error.message)
      else setUser(data.user)
    }
    signIn()
  }, [])

  if (error) return <p>Error: {error}</p>
  if (!user) return <p>Signing in…</p>
  return <p>Signed in as guest: {user.id}</p>
}

export default App