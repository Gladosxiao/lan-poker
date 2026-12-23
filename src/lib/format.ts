export function formatChips(value: number) {
  return new Intl.NumberFormat('zh-CN').format(value)
}
