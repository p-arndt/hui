import './app.css'
import { mount } from 'svelte'

// The picker is a window of its own on the same page. Imported on demand: the app's modules set up
// the whole workspace as they load.
const root = new URLSearchParams(location.search).has('picker')
  ? import('$lib/components/picker/Picker.svelte')
  : import('./App.svelte')

void root.then(({ default: Root }) => mount(Root, { target: document.getElementById('app')! }))
