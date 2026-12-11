import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  template: `
    <h1>Welcome to Acme Vendors</h1>
    <p>Keep track of the vendors your team buys from.</p>
    <p>Not sure where something is? Click the <strong>?</strong> button and ask.</p>
    <p><a routerLink="/vendors">Go to vendors</a></p>
  `,
})
export class HomePage {}
