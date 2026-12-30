from unittest.mock import patch
import sys
sys.path.insert(0,'scripts')
import indexnow as m
url=m.BASE+'/'
body=('<link rel="canonical" href="'+url+'">').encode()
expected={url:m.digest(body)}
with patch.object(m.time,'sleep') as delay,patch.object(m,'get',side_effect=[(url,{},b'old'),(url,{},body)]):
 m.verify_batch([url],expected)
 delay.assert_called_once_with(20)
with patch.object(m.time,'sleep'),patch.object(m,'get',return_value=(url,{'X-Robots-Tag':'noindex'},body)):
 try:m.verify_batch([url],expected)
 except m.DeploymentPending:pass
 else:raise AssertionError('noindex accepted')
print('OK')
