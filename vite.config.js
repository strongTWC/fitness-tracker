import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

// Limit Tailwind compilation to the imported AI Canvas component stylesheet.
// Existing FitCheck styles are handled by Vite as before (no global reset).
const glassTailwind = tailwindcss().map((plugin) => {
  if (plugin.transform?.filter?.id) {
    return {
      ...plugin,
      transform: {
        ...plugin.transform,
        filter: {
          ...plugin.transform.filter,
          id: { ...plugin.transform.filter.id, include: [/\/src\/glass-toggle\.css(?:\?.*)?$/] },
        },
      },
    }
  }
  return plugin
})

export default defineConfig({
  base: '/fitness-tracker/',
  plugins: [react(), glassTailwind],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
})
