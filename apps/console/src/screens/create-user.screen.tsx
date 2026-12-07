import { zodResolver } from '@hookform/resolvers/zod'
import { useForm, useWatch } from 'react-hook-form'
import { CreateResource } from '../components/resource/create-resource.component'
import { Field, Input } from '../components/ui/field.ui'
import { type CreateUserValues, createUserSchema } from '../schemas/create-user.schema'
import { createUser } from '../services/user.service'

export function CreateUserScreen() {
  const form = useForm<CreateUserValues>({ resolver: zodResolver(createUserSchema), defaultValues: { username: '', password: '', admin: false } })
  const { register, control, formState } = form
  const v = useWatch({ control }) as CreateUserValues
  return (
    <CreateResource
      kind="users"
      noun="user"
      form={form}
      create={createUser}
      steps={[
        {
          title: 'Sign-in',
          fields: ['username', 'password', 'admin'],
          content: (
            <>
              <Field label="Username" error={formState.errors.username?.message}>
                {(a) => <Input {...a} {...register('username')} autoFocus autoComplete="off" />}
              </Field>
              <Field label="First password" hint="At least 12 characters. Tell it to them; they can change it." error={formState.errors.password?.message}>
                {(a) => <Input {...a} type="password" autoComplete="new-password" {...register('password')} />}
              </Field>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" {...register('admin')} />
                <span>
                  Cluster admin
                  <span className="block text-xs text-muted">Can do anything in every project. Give other users a role per project under Project members.</span>
                </span>
              </label>
            </>
          ),
        },
      ]}
      review={[
        ['Username', v.username],
        ['Cluster admin', v.admin ? 'Yes' : 'No'],
      ]}
    />
  )
}
