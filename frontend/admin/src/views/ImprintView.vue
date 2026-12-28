<script setup lang="ts">
import TextPage from '@/components/TextPage.vue'
</script>

<template>
  <TextPage title="Impressum">
    <div class="flex flex-col gap-4">
      <address class="not-italic">
        Summa Femmer Architekt*innen PartGmbB<br />
        Dieskaustr. 101<br />
        04229 Leipzig<br />
        Deutschland<br />
        Tel. +49 (0)341 223 924 54<br />
        <a href="mailto:mail@summacumfemmer.com" class="underline">mail@summacumfemmer.com</a>
      </address>
      <p>
        Vertreten durch die Partner*innen: Anne Femmer, Florian Summa<br />
        Partnerschaftsregister: Amtsgericht Leipzig, PR 265<br />
        Umsatzsteuer-Identifikationsnummer: DE308222290
      </p>
    </div>
  </TextPage>
</template>
