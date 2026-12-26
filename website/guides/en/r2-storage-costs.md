# Cloudflare R2 free tier and drive storage limits

Estimate storage and requests, set a capacity limit and find out why deleting a file may leave usage unchanged.

## Read account usage

Check monthly storage and operations across the entire R2 account. The [official R2 pricing page](https://developers.cloudflare.com/r2/pricing/) lists the following Standard allowances, checked December 26, 2026. Infrequent Access is excluded. Check the source for changes.

| Resource | Monthly free allowance |
| --- | --- |
| Standard storage | 10 GB-month |
| Class A operations such as writes and lists | 1 million |
| Class B operations such as reads | 10 million |

Keeping 8 GB for a full month uses about 8 GB-month. A second bucket holding another 4 GB all month brings the total to about 12 GB-month. Frequent syncs and directory listings also generate requests.

## Set a drive limit

Open **Settings → Storage capacity** and set a maximum. Leave room for other buckets and uploads in progress. Writes that increase usage past the limit will fail while reads remain available. This setting cannot cap requests, Workers charges or writes made outside Davflare.

## Find space after deletion

Trash, thumbnails, hosted images, published copies and pending uploads count toward usage. Check for files you need to recover before emptying trash. If counters still look wrong, stop all uploads and review incomplete transfers before recounting.
