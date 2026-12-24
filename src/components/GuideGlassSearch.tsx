import GlassSearchBar, { GlassSearchContext } from '@/components/aicanvas/glass-search-bar'
import '../glass-toggle.css'
import '../glass-search-fitcheck.css'

export default function GuideGlassSearch({ query, onChange, suggestions }: {
  query: string
  onChange: (value: string) => void
  suggestions: string[]
}) {
  return <GlassSearchContext.Provider value={{ query, onChange, suggestions }}><GlassSearchBar /></GlassSearchContext.Provider>
}
