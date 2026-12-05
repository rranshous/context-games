---
path: /explore/
title: Explore
description: Watch the four worlds of the Climb develop, from the founders to the last checkpoint: the whole tower of steps, who lives on each, and a close-up of any step at any moment.
class: explore
---

<p class="kicker">Observatory · four worlds · tick 0 to the last checkpoint</p>

# Explore

<p class="lede">Every run was saved as it went: a checkpoint every thousand ticks, the whole world each time. Here are about a hundred of them per run. Scrub through a run, watch the steps open and fill, and pick any step to see it up close.</p>

<div id="explore" class="explore">
  <div class="ex-seeds" role="tablist" aria-label="Run"></div>
  <div class="ex-time">
    <button class="ex-play" type="button" aria-label="Play">▶</button>
    <div class="ex-chart"><canvas aria-label="Bodies alive over the run; click or drag to move through time"></canvas><div class="ex-tip"></div></div>
  </div>
  <div class="ex-readout mono"></div>
  <div class="ex-body">
    <figure class="ex-tower">
      <div class="ex-towerwrap"><div class="ex-labels"></div><img class="ex-map" alt="The whole world at this moment, every step drawn as a band of equal height"><img class="ex-true" alt="The whole world in true proportion"></div>
      <figcaption>Every step drawn the same height, top of the air to the deepest water. The thin strip beside it is the world in true proportion. Click a step to look closer.</figcaption>
    </figure>
    <div class="ex-side">
      <h2 class="ex-steptitle"></h2>
      <figure class="ex-crop"><img alt=""><figcaption></figcaption></figure>
      <table class="ex-stats"><tbody></tbody></table>
    </div>
  </div>
  <div class="ex-legend"></div>
  <h2>Moments</h2>
  <ul class="ex-moments"></ul>
</div>

<noscript><p class="note">The explorer needs JavaScript.</p></noscript>

<p class="note">How these were made: each frame is read straight from a saved checkpoint, with nothing re-run. Bodies are the only bright colour, stronger where they're denser. Blues are insulation, turning violet at seven points; yellows and oranges are armor, turning brown past four. Red marks bodies that eat only the dead. The close-ups are one cell per pixel, cut from the busiest part of the step. See <a href="/methods/">methods</a>.</p>

<script type="module" src="/assets/explore.js"></script>
