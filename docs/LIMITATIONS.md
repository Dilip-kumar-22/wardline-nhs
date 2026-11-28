# Limitations

* **Episodes and admissions, not people.** No unique-patient count can be derived.
* **Activity is not demand.** Counts also depend on capacity, scheduling, coding and how services record care (same-day emergency care in particular has changed).
* **One year of monthly hospital episodes.** No recurrence claim and no forecast for them. The source does not state how monthly values are assigned, or whether the release is final.
* **Calendar effects.** Weekends and bank holidays change which months look low; only calendar days are used in the application.
* **England only.** No regional, provider, specialty or diagnosis detail.
* **No joint distributions.** Age-by-sex, ethnicity and deprivation are separate published tables.
* **Rates are crude.** Not standardised for age or need; ethnicity is unknown for part of the activity.
* **Published totals do not always add up.** Differences are reported with their size and not corrected.
* **The series is revised** after publication; the forecast test uses revised values, so it is retrospective.
* **The forecast is not operational.** One national series, one holdout period; the chosen model did not beat seasonal naive.
* **Accessibility** is checked with automated scans only (no screen-reader, zoom or high-contrast testing); only Microsoft Edge was tested.
