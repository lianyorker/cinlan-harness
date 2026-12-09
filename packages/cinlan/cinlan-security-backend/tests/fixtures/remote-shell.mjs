// One word as a POSIX login shell reads it after ssh concatenates the quoted words. The stand-in clients use it to
// recover the argv a remote shell would hand to the program.
export function unquote(word) {
  if (word.length >= 2 && word.startsWith("'") && word.endsWith("'")) {
    return word.slice(1, -1).replace(/'\\''/g, "'")
  }
  return word
}
