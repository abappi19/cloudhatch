import { Route, Switch } from 'wouter'
import { AppShell } from './components/shell/app-shell.component'
import { AccountScreen } from './screens/account.screen'
import { ActivityScreen } from './screens/activity.screen'
import { ClusterScreen } from './screens/cluster.screen'
import { CreateScreen } from './screens/create.screen'
import { HomeScreen } from './screens/home.screen'
import { InstanceScreen } from './screens/instance.screen'
import { InstancesScreen } from './screens/instances.screen'
import { LaunchInstanceScreen } from './screens/launch-instance.screen'
import { MembersScreen } from './screens/members.screen'
import { NotFoundScreen } from './screens/not-found.screen'
import { ResourceScreen } from './screens/resource.screen'
import { ResourcesScreen } from './screens/resources.screen'
import { SetupScreen } from './screens/setup.screen'
import { SignInScreen } from './screens/sign-in.screen'

/**
 * Setup and sign-in stand alone; everything else is inside the shell. Instances have their own screens;
 * every other service uses the shared list and detail screens with its columns from consts/columns.const.tsx,
 * and its create wizard from screens/create.screen.tsx.
 */
export function App() {
  return (
    <Switch>
      <Route path="/setup" component={SetupScreen} />
      <Route path="/sign-in" component={SignInScreen} />
      <Route>
        <AppShell>
          <Switch>
            <Route path="/" component={HomeScreen} />
            <Route path="/instances" component={InstancesScreen} />
            <Route path="/instances/new" component={LaunchInstanceScreen} />
            <Route path="/instances/:id">{({ id }) => <InstanceScreen id={id} />}</Route>
            <Route path="/activity" component={ActivityScreen} />
            <Route path="/account" component={AccountScreen} />
            <Route path="/cluster" component={ClusterScreen} />
            <Route path="/members" component={MembersScreen} />
            <Route path="/:kind">{({ kind }) => <ResourcesScreen kind={kind} />}</Route>
            <Route path="/:kind/new">{({ kind }) => <CreateScreen kind={kind} />}</Route>
            <Route path="/:kind/:id">{({ kind, id }) => <ResourceScreen kind={kind} id={id} />}</Route>
            <Route component={NotFoundScreen} />
          </Switch>
        </AppShell>
      </Route>
    </Switch>
  )
}
