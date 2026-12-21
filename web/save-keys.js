// Ruffle SharedObject keys. For Blade and Ice only slot 1 holds progress.
// The unsuffixed objects contain sound preferences. Leave those and unknown keys alone.
export function flashSaveGame(key) {
  switch (key) {
    case 'appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1': return 'blade'
    case 'appassets.androidplatform.net/ui/flash/ice.swf/so_badicecream1': return 'ice'
    case 'appassets.androidplatform.net/ui/flash/slime.swf/slime_laboratory_005': return 'slime'
    case 'appassets.androidplatform.net/ui/flash/box.swf/BXHD_2PLAY_6': return 'box'
    case 'appassets.androidplatform.net//PapaLouie2_1':
    case 'appassets.androidplatform.net//PapaLouie2_2':
    case 'appassets.androidplatform.net//PapaLouie2_3': return 'papa'
    default: return ''
  }
}
