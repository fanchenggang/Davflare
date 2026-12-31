# Cloudflare R2 pricing calculator and free tier

Estimate your R2 bill, check the 10 GB-month Standard free tier and see how many files still fit. Enter totals across all buckets in one storage class before allowances.

## How to enter usage

Use the average of daily storage peaks. Holding 8 GB and 4 GB in two buckets for a full month gives 12 GB-month. Enter actual request counts. LIST and PUT count toward A, GET and HEAD toward B.

[Compare R2 and S3 costs](../r2-vs-s3/)

## Free tier and rounding

Standard includes 10 GB-month, 1 million A and 10 million B requests monthly. Round up to whole GB-months and whole millions before applying allowances. With 1,000,001 writes you pay for one million after the allowance.

Per million A / B, Standard costs $4.50 / $0.36 and Infrequent Access costs $9 / $0.90 plus $0.01 per GB retrieved. Internet egress is free. For a rate change within a month or a contract, check your bill.

[Official R2 pricing](https://developers.cloudflare.com/r2/pricing/) · 2026-12-30

## Set a drive limit

Open **Settings → Storage capacity** and set a maximum. Leave room for other buckets and uploads in progress. Writes that increase usage past the limit will fail while reads remain available. This setting cannot cap requests, Workers charges or writes made outside Davflare.

## Find space after deletion

Trash, thumbnails, hosted images, published copies and pending uploads count toward usage. Check for files you need to recover before emptying trash. If counters still look wrong, stop all uploads and review incomplete transfers before recounting.

[Obsidian sync costs and options](../obsidian-sync-options/#step-3)
