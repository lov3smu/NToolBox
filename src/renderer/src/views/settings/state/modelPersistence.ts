type ModelPersistenceTask = () => Promise<any> | any

interface ModelPersistenceBinding {
  flush: () => Promise<unknown>
  enqueue: (_task: ModelPersistenceTask) => Promise<any>
  getSavedModelState?: () => any
}

export function createModelPersistence() {
  let binding: ModelPersistenceBinding | null = null

  function bind(next: ModelPersistenceBinding) {
    binding = next
  }

  async function run(task: ModelPersistenceTask) {
    if (!binding) return task()
    await binding.flush()
    return binding.enqueue(task)
  }

  function getSavedModelState() {
    return binding?.getSavedModelState?.()
  }

  return { bind, run, getSavedModelState }
}
