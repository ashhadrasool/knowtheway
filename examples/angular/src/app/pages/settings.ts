import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-settings',
  template: `
    <h1>Settings</h1>
    <label class="checkbox">
      <input type="checkbox" [checked]="reminders()" (change)="reminders.set(!reminders())" data-guide="settings-reminders" />
      Email me when a vendor has no contact
    </label>
  `,
})
export class SettingsPage {
  protected readonly reminders = signal(true);
}
