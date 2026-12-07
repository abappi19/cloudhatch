import { StackEditor } from '../components/stack-editor.component'

export function CreateStackScreen() {
  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-semibold">Create stack</h1>
      <StackEditor />
    </div>
  )
}
