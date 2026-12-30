<?php

namespace App\Tests\Report;

use App\Report\ExcelWriter;
use App\Report\Report;
use App\Report\Sheet;
use PHPUnit\Framework\TestCase;

class ExcelWriterTest extends TestCase
{
    public function testTextStartingWithEqualsSignStaysText(): void
    {
        $sheet = new Sheet('Stämme', ['Notiz'], [null], [['=1+1']]);
        $empty = new Sheet('Balken', ['Notiz'], [null], []);
        $file = tempnam(sys_get_temp_dir(), 'excel');

        (new ExcelWriter())->write(new Report($sheet, $empty, new Sheet('Hinweise', ['Notiz'], [null], []), new \DateTimeImmutable(), []), $file);

        // The raw XML: OpenSpout's reader reports any text starting with "=" as a formula.
        $zip = new \ZipArchive();
        $zip->open($file);
        $xml = (string) $zip->getFromName('xl/worksheets/sheet1.xml');
        $zip->close();
        unlink($file);

        self::assertStringContainsString('<is><t>=1+1</t></is>', $xml);
        self::assertStringNotContainsString('<f>', $xml);
    }
}
