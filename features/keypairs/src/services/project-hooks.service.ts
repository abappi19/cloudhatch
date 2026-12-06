import { registerProjectHooks } from '@cloudhatch/feature-projects'
import { deleteKeyPair, listKeyPairs } from './key-pairs.service'

registerProjectHooks({
  name: 'key-pairs',
  // Deletes every key pair of a deleted project. Safe to run twice: the second finds none.
  async onProjectDelete(projectId) {
    for (const key of await listKeyPairs(projectId)) await deleteKeyPair(projectId, key.id, 'system')
  },
})
