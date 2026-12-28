/**
 * A runtime list of every member of a union from the backend's types, such as the options of a picker: the
 * `@polinetwork/backend` package publishes types only, so a list the UI iterates is written here. Compilation fails
 * when the backend adds a member the list lacks, and `T` refuses one the backend doesn't have.
 *
 * `everyMember<Icon>()(["code", "book"])`
 */
export function everyMember<T extends string>() {
  return <const L extends readonly T[]>(
    list: L & ([T] extends [L[number]] ? unknown : { missing: Exclude<T, L[number]> })
  ): L => list
}
