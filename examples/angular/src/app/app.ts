import { CUSTOM_ELEMENTS_SCHEMA, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { RoleService, type Role } from './roles';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  // lets the template use the <know-the-way> custom element
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly roles = inject(RoleService);

  protected setRole(role: string): void {
    this.roles.role.set(role as Role);
  }
}
