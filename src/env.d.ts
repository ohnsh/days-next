/// <reference types="astro/client" />
declare namespace App {
  interface Locals {
    cacheOnly?: boolean
    admin?: { id: string; email: string }
  }
}
